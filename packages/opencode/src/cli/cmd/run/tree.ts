// Shared helpers for walking a session's descendant tree from the SDK.
// The server only exposes a one-level `children` endpoint, so consumers
// that need the transitive set (run-mode permission routing, blocker
// bootstrap, etc.) walk the tree client-side. Centralising the BFS here
// keeps the depth invariant consistent across call sites — see
// `run.ts:loop` and `stream.transport.ts:bootstrap`.

import type { OpencodeClient } from "@opencode-ai/sdk/v2"

export type DescendantInfo = { id: string; title?: string }

export async function fetchDescendants(sdk: OpencodeClient, sessionID: string): Promise<DescendantInfo[]> {
  const out: DescendantInfo[] = []
  const seen = new Set<string>([sessionID])
  let frontier = [sessionID]
  while (frontier.length) {
    const batches = await Promise.all(
      frontier.map((id) =>
        sdk.session
          .children({ sessionID: id })
          .then((res) => res.data ?? [])
          .catch(() => []),
      ),
    )
    const next: string[] = []
    for (const batch of batches) {
      for (const child of batch) {
        if (seen.has(child.id)) continue
        seen.add(child.id)
        out.push(child)
        next.push(child.id)
      }
    }
    frontier = next
  }
  return out
}

// Like `fetchDescendants` but returns just the id set including the root.
// Useful when the caller wants membership tests rather than the full info.
export async function fetchDescendantIDs(sdk: OpencodeClient, sessionID: string): Promise<Set<string>> {
  const ids = new Set<string>([sessionID])
  for (const child of await fetchDescendants(sdk, sessionID)) {
    ids.add(child.id)
  }
  return ids
}
