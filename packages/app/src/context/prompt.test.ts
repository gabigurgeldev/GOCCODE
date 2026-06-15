import { beforeAll, describe, expect, mock, test } from "bun:test"
import { ServerScope } from "@/utils/server-scope"

let getPromptSessionCacheKey: typeof import("./prompt").getPromptSessionCacheKey
let isPromptSessionReady: typeof import("./prompt").isPromptSessionReady
let createPromptReady: typeof import("./prompt").createPromptReady
let createPromptRouteScope: typeof import("./prompt").createPromptRouteScope

beforeAll(async () => {
  mock.module("@solidjs/router", () => ({
    useParams: () => ({}),
    useSearchParams: () => [{}],
  }))
  mock.module("@opencode-ai/ui/context", () => ({
    createSimpleContext: () => ({
      use: () => undefined,
      provider: () => undefined,
    }),
  }))
  const mod = await import("./prompt")
  getPromptSessionCacheKey = mod.getPromptSessionCacheKey
  isPromptSessionReady = mod.isPromptSessionReady
  createPromptReady = mod.createPromptReady
  createPromptRouteScope = mod.createPromptRouteScope
})

describe("getPromptSessionCacheKey", () => {
  test("separates prompt sessions by server scope", () => {
    const local = getPromptSessionCacheKey(ServerScope.local, { dir: "/repo", id: "ses_123" })
    const remote = getPromptSessionCacheKey("ssh:debian" as ServerScope, { dir: "/repo", id: "ses_123" })

    expect(String(local)).toBe("local\u0000/repo\u0000ses_123")
    expect(String(remote)).toBe("ssh:debian\u0000/repo\u0000ses_123")
    expect(remote).not.toBe(local)
  })

  test("separates workspace prompt sessions by server scope", () => {
    expect(String(getPromptSessionCacheKey(ServerScope.local, { dir: "/repo", id: undefined }))).toBe(
      "local\u0000/repo\u0000__workspace__",
    )
  })

  test("keeps explicit draft sessions keyed by draft id", () => {
    expect(getPromptSessionCacheKey(ServerScope.local, { draftID: "draft_123" })).toBe("draft:draft_123")
  })
})

describe("isPromptSessionReady", () => {
  test("returns the readiness accessor value instead of the accessor function", () => {
    expect(isPromptSessionReady({ ready: () => false })).toBe(false)
    expect(isPromptSessionReady({ ready: () => true })).toBe(true)
  })
})

describe("createPromptReady", () => {
  test("exposes a lazy promise property without reading the session during construction", () => {
    let calls = 0
    const promise = Promise.resolve(true)
    const ready = createPromptReady(() => {
      calls++
      return { ready: Object.assign(() => true, { promise }) }
    })

    expect(calls).toBe(0)
    expect(ready()).toBe(true)
    expect(calls).toBe(1)
    expect(ready.promise).toBe(promise)
    expect(calls).toBe(2)
  })
})

describe("createPromptRouteScope", () => {
  test("returns undefined until a draft or directory scope is available", () => {
    expect(createPromptRouteScope({})).toBeUndefined()
  })

  test("prefers draft scope over route directory scope", () => {
    expect(createPromptRouteScope({ draftId: "draft-1", dir: "/tmp/project", id: "ses_1" })).toEqual({
      draftID: "draft-1",
    })
  })

  test("uses route directory scope when available", () => {
    expect(createPromptRouteScope({ dir: "/tmp/project", id: "ses_1" })).toEqual({
      dir: "/tmp/project",
      id: "ses_1",
    })
  })
})
