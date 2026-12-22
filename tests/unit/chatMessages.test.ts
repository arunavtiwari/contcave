import { describe, expect, it } from "vitest";

import { mergeMessages, toChatMessage } from "@/app/(main)/dashboard/chat/chatMessages";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString();

const message = (id: string, minute: number, text = id) => ({
  id,
  text,
  senderId: "u1",
  name: "Asha",
  timestamp: at(minute),
});

describe("toChatMessage", () => {
  it("rejects payloads without text or a sender", () => {
    expect(toChatMessage({})).toBeNull();
    expect(toChatMessage({ data: { senderId: "u1" } })).toBeNull();
    expect(toChatMessage({ data: { text: "hi" } })).toBeNull();
  });

  it("falls back to the transport id, time and a default name", () => {
    const parsed = toChatMessage({
      id: "transport-1",
      timestamp: Date.parse(at(5)),
      data: { text: "hi", senderId: null, timestamp: "not a date", name: " " },
    });
    expect(parsed).toEqual({ id: "transport-1", text: "hi", senderId: null, name: "Anonymous", timestamp: at(5) });
  });
});

describe("mergeMessages", () => {
  it("drops repeats and sorts by time", () => {
    const merged = mergeMessages([message("b", 2), message("a", 1)], [message("b", 2), message("c", 0)]);
    expect(merged.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });
});
