import { DAY_MS } from "@/lib/time";

export const REVIEW_WINDOW_DAYS = 14;

/** Sessions completed before this can no longer be reviewed. */
export const reviewableSince = (now = new Date()) => new Date(now.getTime() - REVIEW_WINDOW_DAYS * DAY_MS);
