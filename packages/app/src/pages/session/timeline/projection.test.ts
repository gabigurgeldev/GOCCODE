import { describe, expect, test } from "bun:test"
import type { AssistantMessage, Message, Part, UserMessage } from "@opencode-ai/sdk/v2"
import { selectVisibleMessages, visiblePartsForMessage } from "./revert"

const user = (id: string, created: number) =>
  ({ id, sessionID: "ses_test", role: "user", time: { created } }) as UserMessage

const assistant = (id: string, parentID: string, created: number) =>
  ({ id, parentID, sessionID: "ses_test", role: "assistant", time: { created } }) as AssistantMessage

const text = (id: string, messageID: string) =>
  ({ id, messageID, sessionID: "ses_test", type: "text", text: id }) as Extract<Part, { type: "text" }>

describe("timeline projection", () => {
  test("keeps only the boundary assistant for part-level reverts", () => {
    const messages: Message[] = [user("u1", 1), assistant("a1", "u1", 2), assistant("a2", "u1", 3), user("u2", 4)]

    expect(selectVisibleMessages(messages, { messageID: "a1", partID: "p2" }).map((message) => message.id)).toEqual([
      "u1",
      "a1",
    ])
  })

  test("trims boundary assistant parts before part-level revert", () => {
    const parts = [text("p1", "a1"), text("p2", "a1"), text("p3", "a1")]

    expect(visiblePartsForMessage("a1", parts, { messageID: "a1", partID: "p2" }).map((part) => part.id)).toEqual([
      "p1",
    ])
    expect(visiblePartsForMessage("a2", parts, { messageID: "a1", partID: "p2" })).toBe(parts)
  })
})
