import { z } from "zod";

const SNAPSHOT_PREFIX = "contcave:feed:";

export type FeedSnapshot<T extends { id: string }> = {
    url: string;
    items: T[];
    loaded: { page: number; firstId?: string }[];
    totalPages: number;
    anchor: FeedAnchor | null;
    returnPending: boolean;
    savedAt: number;
};

export type FeedAnchor = { id: string; offset: number };

export const RETURN_TTL_MS = 30 * 60 * 1000;

const snapshotSchema = z.object({
    url: z.string(),
    items: z.array(z.object({ id: z.string() }).passthrough()),
    loaded: z.array(z.object({ page: z.number().int().positive(), firstId: z.string().optional() })).min(1),
    totalPages: z.number().int().nonnegative(),
    anchor: z.object({ id: z.string(), offset: z.number() }).nullable(),
    returnPending: z.boolean(),
    savedAt: z.number(),
});

export const feedSnapshotKey = (feedKey: string) => `${SNAPSHOT_PREFIX}${feedKey}`;

export function writeFeedSnapshot<T extends { id: string }>(storage: Storage, feedKey: string, snapshot: FeedSnapshot<T>): boolean {
    try {
        storage.setItem(feedSnapshotKey(feedKey), JSON.stringify(snapshot));
        return true;
    } catch {
        return false;
    }
}

export function readFeedSnapshot<T extends { id: string }>(storage: Storage, feedKey: string, url: string, now = Date.now()): FeedSnapshot<T> | null {
    try {
        const raw = storage.getItem(feedSnapshotKey(feedKey));
        const parsed = raw ? snapshotSchema.safeParse(JSON.parse(raw)) : null;
        if (!parsed?.success) return null;
        const { url: savedUrl, returnPending, savedAt } = parsed.data;
        if (savedUrl !== url || !returnPending || now - savedAt > RETURN_TTL_MS) return null;
        return parsed.data as FeedSnapshot<T>;
    } catch {
        return null;
    }
}
