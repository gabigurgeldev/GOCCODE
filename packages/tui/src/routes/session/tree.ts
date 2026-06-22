import type { Session } from "@opencode-ai/sdk/v2"

// Walk the in-memory session list and return root + every transitive
// subagent under it. Pure function over a session snapshot so callers
// can wrap it in `createMemo` and have it track only what changed.
//
// Returns `[]` when `rootID` is not in `sessions` so the caller can
// treat an unknown root the same as an empty tree without a special
// case.
export function descendantsOf(sessions: readonly Session[], rootID: string): Session[] {
  const byParent = new Map<string, Session[]>()
  let root: Session | undefined
  for (const s of sessions) {
    if (s.id === rootID) root = s
    if (!s.parentID) continue
    const bucket = byParent.get(s.parentID)
    if (bucket) bucket.push(s)
    else byParent.set(s.parentID, [s])
  }
  if (!root) return []
  const out: Session[] = [root]
  const queue = [rootID]
  while (queue.length) {
    const id = queue.shift()!
    const kids = byParent.get(id)
    if (!kids) continue
    for (const kid of kids) {
      out.push(kid)
      queue.push(kid.id)
    }
  }
  return out
}
