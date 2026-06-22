import { Layer, ManagedRuntime } from "effect"
import { attach } from "./run-service"
import * as Observability from "@opencode-ai/core/observability"

import { FSUtil } from "@opencode-ai/core/fs-util"
import { Database } from "@opencode-ai/core/database/database"
import { Auth } from "@/auth"
import { Account } from "@/account/account"
import { Config } from "@/config/config"
import { Git } from "@/git"
import { Ripgrep } from "@opencode-ai/core/ripgrep"
import { Storage } from "@/storage/storage"
import { Snapshot } from "@/snapshot"
import { Plugin } from "@/plugin"
import { ModelsDev } from "@opencode-ai/core/models-dev"
import { Provider } from "@/provider/provider"
import { ProviderAuth } from "@/provider/auth"
import { Agent } from "@/agent/agent"
import { Skill } from "@/skill"
import { Discovery } from "@/skill/discovery"
import { Question } from "@/question"
import { Permission } from "@/permission"
import { Todo } from "@/session/todo"
import { Session } from "@/session/session"
import { SessionStatus } from "@/session/status"
import { SessionRunState } from "@/session/run-state"
import { SessionProcessor } from "@/session/processor"
import { SessionCompaction } from "@/session/compaction"
import { SessionRevert } from "@/session/revert"
import { SessionSummary } from "@/session/summary"
import { SessionPrompt } from "@/session/prompt"
import { Interrupt } from "@/session/interrupt"
import { Instruction } from "@/session/instruction"
import { LLM } from "@/session/llm"
import { LSP } from "@/lsp/lsp"
import { MCP } from "@/mcp"
import { McpAuth } from "@/mcp/auth"
import { Command } from "@/command"
import { Truncate } from "@/tool/truncate"
import { ToolRegistry } from "@/tool/registry"
import { Format } from "@/format"
import { InstanceLayer } from "@/project/instance-layer"
import { Project } from "@/project/project"
import { Vcs } from "@/project/vcs"
import { Workspace } from "@/control-plane/workspace"
import { Worktree } from "@/worktree"
import { Installation } from "@/installation"
import { ShareNext } from "@/share/share-next"
import { SessionShare } from "@/share/session"
import { Npm } from "@opencode-ai/core/npm"
import { memoMap } from "@opencode-ai/core/effect/memo-map"
import { BackgroundJob } from "@/background/job"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { EventV2Bridge } from "@/event-v2-bridge"
import { S2SPoller } from "@/s2s/poller"
import { S2SStore } from "@/s2s/store"

// S2S leaf layers (S2SStore + S2SPoller) live in a sub-merge that is
// provided TO the main AppLayer, satisfying the poller's requirements
// (RuntimeFlags, S2SStore, Messaging, Session, SessionStatus,
// SessionPrompt — all of which are exported by the main AppLayer).
// This keeps S2SPoller out of the ToolRegistry dependency chain
// (which would create a SessionPrompt → ToolRegistry → Messaging →
// SessionPrompt cycle) and matches the memory-#213 rule that the
// poller belongs in the long-lived AppLayer rather than the per-tool
// layer graph.
const s2sLeaf = Layer.mergeAll(S2SStore.defaultLayer, S2SPoller.layer)

const mainApp = Layer.mergeAll(
  Npm.defaultLayer,
  FSUtil.defaultLayer,
  Database.defaultLayer,
  Auth.defaultLayer,
  Account.defaultLayer,
  Config.defaultLayer,
  Git.defaultLayer,
  Storage.defaultLayer,
  Snapshot.defaultLayer,
  Plugin.defaultLayer,
  ModelsDev.defaultLayer,
  Provider.defaultLayer,
  ProviderAuth.defaultLayer,
  Agent.defaultLayer,
  Skill.defaultLayer,
  Discovery.defaultLayer,
  Question.defaultLayer,
  Permission.defaultLayer,
  Todo.defaultLayer,
  Session.defaultLayer,
  SessionStatus.defaultLayer,
  BackgroundJob.defaultLayer,
  RuntimeFlags.defaultLayer,
  EventV2Bridge.defaultLayer,
  SessionRunState.defaultLayer,
  SessionProcessor.defaultLayer,
  SessionCompaction.defaultLayer,
  SessionRevert.defaultLayer,
  SessionSummary.defaultLayer,
  SessionPrompt.defaultLayer,
  Interrupt.defaultLayer,
  Instruction.defaultLayer,
  LLM.defaultLayer,
  LSP.defaultLayer,
  MCP.defaultLayer,
  McpAuth.defaultLayer,
  Command.defaultLayer,
  Truncate.defaultLayer,
  ToolRegistry.defaultLayer,
  Format.defaultLayer,
  Project.defaultLayer,
  Vcs.defaultLayer,
  Workspace.defaultLayer,
  Worktree.appLayer,
  Installation.defaultLayer,
  ShareNext.defaultLayer,
  SessionShare.defaultLayer,
).pipe(
  Layer.provideMerge(Ripgrep.defaultLayer),
  Layer.provideMerge(InstanceLayer.layer),
  Layer.provideMerge(Observability.layer),
)

// The poller requires services provided by mainApp (RuntimeFlags,
// S2SStore, Messaging, Session, SessionStatus, SessionPrompt).
// `s2sLeaf.pipe(Layer.provideMerge(mainApp))` is the right direction:
// provide mainApp's services to s2sLeaf (satisfying s2sLeaf's deps),
// then merge. The result exposes s2sLeaf's services (S2SStore +
// S2SPoller) on top of mainApp's. Same as the in-mergeAll variant
// functionally, but keeps tsgo's variadic-tuple inference under its
// depth limit (47 vs 49 in one mergeAll would otherwise cascade into
// `Effect<…, never, never>` inference failures at the test boundaries).
// `as Layer.Layer<unknown, never, never>` narrows the AppLayer's
// Requirement type to `never` at the export, matching the runtime
// invariant: every dependency of s2sLeaf is satisfied by mainApp
// (which is itself closed via the bottom pipe). Without this,
// downstream callers (notably test/server/httpapi-exercise/index.ts)
// infer wider requirements from AppLayer's static Requirement type
// and the `Effect.runPromise` strict-`never` signature rejects them.
// The Success type is intentionally widened to `unknown` so CLI
// handlers that expect a specific service in their environment type
// still see AppLayer's real Service shape via the AppServices export
// below (a previous attempt to assert Success `never` broke CLI
// command signatures — see friction note in the task-5 return).
export const AppLayer = s2sLeaf.pipe(
  Layer.provideMerge(mainApp),
) as Layer.Layer<unknown, never, never>

const rt = ManagedRuntime.make(AppLayer, { memoMap })
type Runtime = Pick<typeof rt, "runSync" | "runPromise" | "runPromiseExit" | "runFork" | "runCallback" | "dispose">

/** Services provided by AppRuntime — i.e. what an Effect run via AppRuntime.runPromise can yield. */
export type AppServices = ManagedRuntime.ManagedRuntime.Services<typeof rt>
const wrap = (effect: Parameters<typeof rt.runSync>[0]) => attach(effect as never) as never

export const AppRuntime: Runtime = {
  runSync(effect) {
    return rt.runSync(wrap(effect))
  },
  runPromise(effect, options) {
    return rt.runPromise(wrap(effect), options)
  },
  runPromiseExit(effect, options) {
    return rt.runPromiseExit(wrap(effect), options)
  },
  runFork(effect) {
    return rt.runFork(wrap(effect))
  },
  runCallback(effect) {
    return rt.runCallback(wrap(effect))
  },
  dispose: () => rt.dispose(),
}
