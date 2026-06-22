import type { AgentSideConnection, PermissionOption, RequestPermissionResponse } from "@agentclientprotocol/sdk"
import type { Event, OpencodeClient } from "@opencode-ai/sdk/v2"
import { applyPatch } from "diff"
import { exists, readText } from "@/util/filesystem"
import type { ACPSession } from "./session"
import { toLocations, toToolKind, type ToolInput } from "./tool"
import { Effect } from "effect"

type PermissionEvent = Extract<Event, { type: "permission.asked" }>
type Reply = "once" | "always" | "reject"
type Connection = Partial<Pick<AgentSideConnection, "requestPermission" | "writeTextFile">>

const permissionOptions: PermissionOption[] = [
  { optionId: "once", kind: "allow_once", name: "Allow once" },
  { optionId: "always", kind: "allow_always", name: "Always allow" },
  { optionId: "reject", kind: "reject_once", name: "Reject" },
]

export class Handler {
  private readonly queues = new Map<string, Promise<void>>()
  // Memoise sessionID -> parentID lookups so events streaming from a
  // deeply nested subagent don't re-fetch the whole chain per event.
  // `parentID` is immutable per session row, so cache entries never go
  // stale; we drop them on `session.deleted` to bound memory.
  private readonly parentIDCache = new Map<string, string | undefined>()

  constructor(
    private readonly input: {
      sdk: OpencodeClient
      connection: Connection
      session: ACPSession.Interface
    },
  ) {}

  // Invoked from the event subscription on `session.deleted` so the
  // parentID cache tracks live sessions only.
  forgetSession(sessionID: string) {
    this.parentIDCache.delete(sessionID)
  }

  handle(event: PermissionEvent) {
    const permission = event.properties
    const previous = this.queues.get(permission.sessionID) ?? Promise.resolve()
    const next = previous
      .then(() => this.process(event))
      .catch(() => {})
      .finally(() => {
        if (this.queues.get(permission.sessionID) === next) {
          this.queues.delete(permission.sessionID)
        }
      })
    this.queues.set(permission.sessionID, next)
  }

  // Climb the parent chain from `sessionID` and return the first ACP
  // session the client created (root or load). Used to route permission
  // prompts for nested subagent sessions — the ACP client never sees the
  // leaf id, so we report against the managed ancestor instead. Returns
  // undefined if the chain reaches the root without hitting a managed
  // session, in which case the prompt is foreign (e.g. another ACP
  // agent's session).
  private async resolveManagedAncestor(sessionID: string) {
    const direct = await Effect.runPromise(this.input.session.tryGet(sessionID))
    if (direct) return direct
    let current: string | undefined = sessionID
    const seen = new Set<string>()
    while (current && !seen.has(current)) {
      seen.add(current)
      const parentID = await this.lookupParentID(current)
      if (!parentID) return undefined
      const parent = await Effect.runPromise(this.input.session.tryGet(parentID))
      if (parent) return parent
      current = parentID
    }
    // Revisiting a session means parent_id forms a cycle, which is a
    // corruption signal, not normal behaviour. Surface it so future
    // hangs are observable.
    Effect.runSync(Effect.logWarning("parent chain cycle detected", { sessionID, chain: Array.from(seen) }))
    return undefined
  }

  private async lookupParentID(sessionID: string): Promise<string | undefined> {
    if (this.parentIDCache.has(sessionID)) return this.parentIDCache.get(sessionID)
    // Only cache successful lookups. Caching `undefined` on a transient
    // SDK failure (network blip, server restart mid-flight) would poison
    // the chain — the next permission ask for this nested session would
    // re-use the false negative, fail to find an ancestor, and the tool
    // call would hang forever. That is exactly the symptom this fix is
    // meant to prevent, so we accept paying the SDK round-trip again on
    // the next call rather than risk a permanent silent hang. `throwOnError`
    // is required so an HTTP-level failure (5xx during a server restart)
    // rejects into the catch instead of resolving to an empty-data envelope
    // whose `undefined` parentID would otherwise be cached as a false
    // negative.
    const res = await this.input.sdk.session.get({ sessionID }, { throwOnError: true }).catch(() => undefined)
    if (!res) return undefined
    const parentID = res.data?.parentID
    this.parentIDCache.set(sessionID, parentID)
    return parentID
  }

  private async process(event: PermissionEvent) {
    const permission = event.properties
    // Permissions raised inside a nested subagent carry the deepest
    // session's ID, which the ACP client never explicitly created. Walk
    // up to the managed ancestor so the prompt is routed somewhere the
    // client knows about; otherwise the deferred on the server never
    // resolves and the nested tool call (including MCP calls) hangs.
    const session = await this.resolveManagedAncestor(permission.sessionID)
    if (!session) return

    if (!this.input.connection.requestPermission) {
      await this.reply(permission.id, "reject", session.cwd)
      return
    }

    const result = await this.input.connection
      .requestPermission({
        // Route to the managed ancestor's id (resolved above), not the
        // leaf subagent id the client never created. The queue remains
        // keyed by the leaf `permission.sessionID` so concurrent
        // subagents under one ancestor don't back-pressure each other.
        sessionId: session.id,
        toolCall: {
          toolCallId: permission.tool?.callID ?? permission.id,
          status: "pending",
          title: permission.permission,
          rawInput: permission.metadata,
          kind: toToolKind(permission.permission),
          locations: toLocations(permission.permission, permission.metadata),
        },
        options: permissionOptions,
      })
      .catch(async () => {
        await this.reply(permission.id, "reject", session.cwd)
        return undefined
      })

    if (!result) return

    const reply = selectedReply(result)
    if (reply !== "once" && reply !== "always") {
      await this.reply(permission.id, "reject", session.cwd)
      return
    }

    if (permission.permission === "edit") {
      await this.writeProposedEdit(session.id, permission.metadata).catch(() => {})
    }

    await this.reply(permission.id, reply, session.cwd)
  }

  private async reply(requestID: string, reply: Reply, directory: string) {
    await this.input.sdk.permission.reply({
      requestID,
      reply,
      directory,
    })
  }

  private async writeProposedEdit(sessionId: string, metadata: ToolInput) {
    const filepath = stringValue(metadata.filepath)
    const diff = stringValue(metadata.diff)
    if (!filepath || !diff || !this.input.connection.writeTextFile) return

    const content = (await exists(filepath)) ? await readText(filepath) : ""
    const next = applyPatch(content, diff)
    if (next === false) {
      return
    }

    void this.input.connection.writeTextFile({
      sessionId,
      path: filepath,
      content: next,
    })
  }
}

function selectedReply(result: RequestPermissionResponse): Reply {
  if (result.outcome.outcome !== "selected") return "reject"
  if (result.outcome.optionId === "once" || result.outcome.optionId === "always") return result.outcome.optionId
  return "reject"
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : undefined
}

export * as ACPPermission from "./permission"
