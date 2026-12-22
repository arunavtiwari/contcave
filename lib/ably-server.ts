import "server-only";

import Ably from "ably";
import { NextResponse } from "next/server";

import { createErrorResponse } from "@/lib/api-utils";

type RealtimeEvent = { channel: string; name: string; data: unknown };
type ChannelCapability = Record<string, Array<"subscribe" | "history">>;

let restClient: Ably.Rest | null = null;

function getAblyRest(): Ably.Rest | null {
  const key = process.env.ABLY_CHAT_API?.trim();
  if (!key) return null;
  restClient ??= new Ably.Rest({ key });
  return restClient;
}

export async function publishRealtime(events: RealtimeEvent[]) {
  const ably = getAblyRest();
  if (!ably) return;
  const outcomes = await Promise.allSettled(events.map(({ channel, name, data }) => ably.channels.get(channel).publish(name, data)));
  outcomes.forEach((outcome, index) => {
    if (outcome.status === "rejected") console.error(`[Ably] Failed to publish ${events[index].name}`, outcome.reason);
  });
}

export async function ablyTokenResponse(params: { clientId: string; capability: ChannelCapability; ttlMs: number }) {
  const ably = getAblyRest();
  if (!ably) return createErrorResponse("Server configuration error", 500);

  const tokenRequest = await ably.auth.createTokenRequest({
    capability: JSON.stringify(params.capability),
    clientId: params.clientId,
    ttl: params.ttlMs,
  });
  return NextResponse.json(tokenRequest, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Vary: "Cookie",
    },
  });
}
