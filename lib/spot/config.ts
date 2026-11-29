import "server-only";

import { claudeConfigured } from "@/lib/ai/claude";
import { getBooleanSetting, SPOT_ENABLED_SETTING } from "@/lib/settings/appSettings";

export const SPOT_TURN_MS = 50_000;

export const SPOT_MAX_TOKENS = 1_500;
export const PLANNER_MAX_TOKENS = 3_000;
export const PLANNER_TIMEOUT_MS = 30_000;

export const SPOT_HISTORY_COST_CAP_CHARS = 60_000;

export const MAX_TOOL_ROUNDS = 6;

export const MAX_TOOL_CALLS_PER_ROUND = 4;

export const MAX_TURNS_PER_CONVERSATION = 40;

export const RATE_LIMITS = {
    perMinute: 8,
    perDay: 120,
    anonymousPerDay: 30,
} as const;

export const MAX_PLANS_PER_CONVERSATION = 3;

export const SHORTLIST_TTL_DAYS = 30;

export const CONVERSATION_RESUME_DAYS = 7;

export const VISITOR_COOKIE = "cc_concierge_vid";

export const VISITOR_COOKIE_DAYS = 180;

export const spotEnabled = async () => claudeConfigured() && (await getBooleanSetting(SPOT_ENABLED_SETTING, true));
