"use client";

import Ably from "ably";
import { useEffect, useState } from "react";

import { type AblyMessageLike, type Message, toChatMessage } from "./chatMessages";

interface ChatChannelOptions {
  reservationId: string;
  userId: string | null;
  onMessages: (incoming: Message[]) => void;
}

function closeChannel(channel: Ably.RealtimeChannel, listener: (incoming: AblyMessageLike) => void) {
  try {
    channel.unsubscribe("chat", listener);
    channel.off();
    if (channel.state === "attached" || channel.state === "attaching") {
      void channel.detach().catch(() => undefined);
    }
  } catch (channelError) {
    console.warn("[ChatClient] Ignored Ably channel cleanup error:", channelError);
  }
}

function closeConnection(ably: Ably.Realtime) {
  ably.connection.off();
  setTimeout(() => {
    const connectionState = ably.connection.state;
    if (connectionState === "closed" || connectionState === "closing") return;
    try {
      ably.close();
    } catch (closeError) {
      console.warn("[ChatClient] Ignored Ably close error during cleanup:", closeError);
    }
  }, 0);
}

export function useChatChannel({ reservationId, userId, onMessages }: ChatChannelOptions) {
  const [isChannelReady, setIsChannelReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reservationId || !userId) {
      setIsChannelReady(false);
      setError("Authentication is required to access this chat.");
      return;
    }

    let isDisposed = false;
    let ably: Ably.Realtime | null = null;
    let channel: Ably.RealtimeChannel | null = null;

    const reportConnection = (ready: boolean, message: string | null) => () => {
      if (isDisposed) return;
      setIsChannelReady(ready);
      setError(message);
    };

    const handleIncomingMessage = (incoming: AblyMessageLike) => {
      if (isDisposed) return;
      const normalized = toChatMessage(incoming);
      if (normalized) onMessages([normalized]);
    };

    const initialize = async () => {
      try {
        setError(null);
        setIsChannelReady(false);

        ably = new Ably.Realtime({
          authUrl: "/api/ablychat",
          authMethod: "POST",
          authParams: { reservationId },
          clientId: userId,
          useTokenAuth: true,
        });

        ably.connection.on("failed", reportConnection(false, "Realtime connection failed. Please refresh and try again."));
        ably.connection.on("suspended", reportConnection(false, "Realtime connection was suspended. Trying to recover."));
        ably.connection.on("connected", reportConnection(true, null));

        channel = ably.channels.get(`chat:${reservationId}`);
        void channel.subscribe("chat", handleIncomingMessage);
        await channel.attach();
        if (isDisposed) return;
        setIsChannelReady(true);

        const history = await channel.history({ limit: 100 });
        if (isDisposed) return;
        onMessages(
          history.items
            .map((message) => toChatMessage(message as AblyMessageLike))
            .filter((message): message is Message => Boolean(message))
        );
      } catch (err) {
        if (isDisposed) return;
        console.error("[ChatClient] Initialization error:", err);
        setError(err instanceof Error ? err.message : "Failed to initialize chat.");
      }
    };

    void initialize();

    return () => {
      isDisposed = true;
      if (channel) closeChannel(channel, handleIncomingMessage);
      if (ably) closeConnection(ably);
    };
  }, [reservationId, userId, onMessages]);

  return { isChannelReady, error, setError };
}
