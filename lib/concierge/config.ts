import "server-only";

import { claudeConfigured } from "@/lib/ai/claude";

export const CONCIERGE_TURN_MS = 50_000;

export const CONCIERGE_MAX_TOKENS = 1_500;
export const PLANNER_MAX_TOKENS = 3_000;
export const PLANNER_TIMEOUT_MS = 30_000;

export const CONCIERGE_HISTORY_COST_CAP_CHARS = 60_000;

export const MAX_TOOL_ROUNDS = 6;

export const MAX_TURNS_PER_CONVERSATION = 40;

export const RATE_LIMITS = {
    perMinute: 8,
    perDay: 120,
} as const;

export const MAX_PLANS_PER_CONVERSATION = 3;

export const SHORTLIST_TTL_DAYS = 30;

export const CONVERSATION_RESUME_DAYS = 7;

export const VISITOR_COOKIE = "cc_concierge_vid";

export const VISITOR_COOKIE_DAYS = 180;

export const conciergeEnabled = () => process.env.CONCIERGE_ENABLED !== "false" && claudeConfigured();
