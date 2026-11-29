import "server-only";

import type { Prisma } from "@prisma/client";

import { isObjectId } from "@/lib/db/objectId";
import prisma from "@/lib/prismadb";
import { DAY_MS } from "@/lib/time";

import { CONVERSATION_RESUME_DAYS } from "./config";
import type { ChatMessage } from "./model";
import { readTranscript } from "./transcript";
import type { SpotBrief, TranscriptMessage } from "./types";

export type ConversationState = {
    id: string;
    channel: "WEB" | "WHATSAPP";
    visitorId: string;
    userId: string | null;
    status: "OPEN" | "HANDED_OFF" | "CLOSED";
    brief: SpotBrief;
    history: ChatMessage[];
    transcript: TranscriptMessage[];
    turnCount: number;
    crmContactId: string | null;
    crmEnquiryId: string | null;
};

const asJson = (value: unknown) => value as Prisma.InputJsonValue;

type Row = NonNullable<Awaited<ReturnType<typeof prisma.spotConversation.findFirst>>>;

const toState = (row: Row): ConversationState => ({
    id: row.id,
    channel: row.channel,
    visitorId: row.visitorId,
    userId: row.userId,
    status: row.status,
    brief: (row.brief ?? {}) as SpotBrief,
    history: (row.history ?? []) as unknown as ChatMessage[],
    transcript: readTranscript(row.transcript),
    turnCount: row.turnCount,
    crmContactId: row.crmContactId,
    crmEnquiryId: row.crmEnquiryId,
});

export async function loadConversation(params: {
    conversationId?: string | null;
    visitorId: string;
    userId?: string | null;
}): Promise<ConversationState | null> {
    const unclaimedOnThisBrowser: Prisma.SpotConversationWhereInput = {
        visitorId: params.visitorId,
        OR: [{ userId: null }, { userId: { isSet: false } }],
    };
    const owner: Prisma.SpotConversationWhereInput = params.userId
        ? { OR: [{ userId: params.userId }, unclaimedOnThisBrowser] }
        : unclaimedOnThisBrowser;

    if (params.conversationId) {
        if (!isObjectId(params.conversationId)) return null;
        const row = await prisma.spotConversation.findFirst({ where: { id: params.conversationId, ...owner } });
        return row ? toState(row) : null;
    }
    const row = await prisma.spotConversation.findFirst({
        where: { ...owner, channel: "WEB", lastMessageAt: { gte: new Date(Date.now() - CONVERSATION_RESUME_DAYS * DAY_MS) } },
        orderBy: { lastMessageAt: "desc" },
    });
    return row ? toState(row) : null;
}

export async function createConversation(params: { visitorId: string; userId?: string | null }): Promise<ConversationState> {
    const row = await prisma.spotConversation.create({
        data: { channel: "WEB", visitorId: params.visitorId, userId: params.userId ?? null, history: [], transcript: [], brief: {} },
    });
    return toState(row);
}

export async function saveTurn(state: ConversationState, handoffReason?: string | null): Promise<boolean> {
    const result = await prisma.spotConversation.updateMany({
        where: { id: state.id, turnCount: state.turnCount - 1 },
        data: {
            status: state.status,
            userId: state.userId,
            brief: asJson(state.brief),
            history: asJson(state.history),
            transcript: asJson(state.transcript),
            turnCount: state.turnCount,
            lastMessageAt: new Date(),
            ...(handoffReason ? { handoffReason } : {}),
        },
    });
    return result.count === 1;
}

export async function logToolCall(entry: { conversationId: string; tool: string; input: unknown; ok: boolean; rejected?: boolean; error?: string; ms: number }) {
    try {
        await prisma.spotToolCall.create({
            data: {
                conversationId: entry.conversationId,
                tool: entry.tool,
                input: asJson(entry.input ?? {}),
                ok: entry.ok,
                rejected: entry.rejected ?? false,
                error: entry.error?.slice(0, 300) ?? null,
                ms: Math.round(entry.ms),
            },
        });
    } catch (error) {
        console.error("[spot] tool log failed", error instanceof Error ? error.message : error);
    }
}
