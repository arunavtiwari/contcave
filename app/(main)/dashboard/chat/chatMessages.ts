export interface Message {
  id: string;
  text: string;
  senderId: string | null;
  name: string;
  timestamp: string;
}

export interface AblyMessageLike {
  id?: string | null;
  timestamp?: number | null;
  data?: Partial<Message>;
}

function buildMessageId(message: Pick<Message, "text" | "senderId" | "timestamp">) {
  return `${message.timestamp}:${message.senderId || "system"}:${message.text}`;
}

export function toChatMessage(message: AblyMessageLike): Message | null {
  if (!message?.data || typeof message.data !== "object") {
    return null;
  }

  const { id, text, senderId, name, timestamp } = message.data;

  if (typeof text !== "string" || (senderId !== null && typeof senderId !== "string")) {
    return null;
  }

  const normalizedTimestamp =
    typeof timestamp === "string" && !Number.isNaN(Date.parse(timestamp))
      ? timestamp
      : typeof message.timestamp === "number"
        ? new Date(message.timestamp).toISOString()
        : new Date().toISOString();
  const messageId =
    typeof id === "string" && id.length > 0
      ? id
      : typeof message.id === "string" && message.id.length > 0
        ? message.id
        : buildMessageId({
          text,
          senderId: senderId || null,
          timestamp: normalizedTimestamp,
        });

  return {
    id: messageId,
    text,
    senderId: senderId || null,
    name: typeof name === "string" && name.trim().length > 0 ? name : "Anonymous",
    timestamp: normalizedTimestamp,
  };
}

export function mergeMessages(existing: Message[], incoming: Message[]) {
  const messageMap = new Map<string, Message>();

  for (const message of [...existing, ...incoming]) {
    messageMap.set(message.id, message);
  }

  return Array.from(messageMap.values()).sort(
    (left, right) => new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime()
  );
}
