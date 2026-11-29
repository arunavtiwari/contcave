import type { StudioFeedItem } from "@/types/listing";

export const CONCIERGE_NAME = "Spot";

export type ConciergeBrief = {
    city?: string;
    date?: string;
    shootType?: string;
    hours?: number;
    people?: number;
    budgetTotal?: number;
    budgetPerHour?: number;
    aesthetics?: string[];
    notes?: string;
};

export type StudioPick = {
    studio: StudioFeedItem;
    href: string;
    estimate: string | null;
    availability: string;
    fallback: boolean;
};

export type StudioRef = { id: string; title: string; url: string };

export type ConciergeCard =
    | { type: "studios"; items: StudioPick[]; notices: string[] }
    | {
          type: "availability";
          studio: StudioRef;
          date: string;
          openHours: string | null;
          windows: { from: string; to: string }[];
          minimumHours: number;
          closedReason: string | null;
      }
    | {
          type: "quote";
          studio: StudioRef;
          date: string;
          from: string;
          to: string;
          hours: number;
          lines: { label: string; amount: number }[];
          gst: number;
          total: number;
          note: string | null;
      }
    | {
          type: "plan";
          title: string;
          schedule: { time: string; what: string }[];
          shots: string[];
          checklist: string[];
          budget: { label: string; amount: number }[];
          budgetTotal: number | null;
      }
    | { type: "book"; studio: StudioRef; date: string | null; from: string | null; to: string | null }
    | { type: "shortlist"; url: string; count: number }
    | { type: "handoff"; url: string; reason: string };

export type TranscriptMessage = {
    id: string;
    role: "user" | "assistant";
    text: string;
    cards: ConciergeCard[];
    at: string;
};

export type ConciergeEvent =
    | { type: "start"; conversationId: string }
    | { type: "status"; text: string }
    | { type: "text"; delta: string }
    | { type: "replace"; text: string }
    | { type: "card"; card: ConciergeCard }
    | { type: "brief"; brief: ConciergeBrief }
    | { type: "suggestions"; items: string[] }
    | { type: "done"; message: TranscriptMessage; handedOff: boolean }
    | { type: "error"; message: string };

export const MAX_USER_MESSAGE_LENGTH = 1200;
