import type { StudioFeedItem } from "@/types/listing";

import type { ConciergeCard, StudioPick, TranscriptMessage } from "./types";

type StoredRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is StoredRecord => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

const isStudio = (value: unknown): value is StudioFeedItem =>
    isRecord(value) && Boolean(text(value.id)) && Boolean(text(value.title)) && Array.isArray(value.imageSrc) && value.imageSrc.every((src) => typeof src === "string");

function readPick(item: unknown): StudioPick | null {
    if (!isRecord(item) || !isStudio(item.studio)) return null;
    const href = text(item.href);
    if (!href) return null;
    return {
        studio: item.studio,
        href,
        estimate: text(item.estimate),
        availability: text(item.availability) ?? "",
        fallback: item.fallback === true,
    };
}

function readCard(card: unknown): ConciergeCard | null {
    if (!isRecord(card) || typeof card.type !== "string") return null;
    if (card.type !== "studios") return card as ConciergeCard;
    const items = Array.isArray(card.items) ? card.items.map(readPick).filter((item): item is StudioPick => item !== null) : [];
    const notices = Array.isArray(card.notices) ? card.notices.filter((notice): notice is string => typeof notice === "string") : [];
    return items.length ? { type: "studios", items, notices } : null;
}

export function readTranscript(stored: unknown): TranscriptMessage[] {
    if (!Array.isArray(stored)) return [];
    return stored.filter(isRecord).map((message) => ({
        ...(message as TranscriptMessage),
        cards: Array.isArray(message.cards) ? message.cards.map(readCard).filter((card): card is ConciergeCard => card !== null) : [],
    }));
}
