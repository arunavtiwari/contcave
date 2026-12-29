import "server-only";

import { scheduleQstashJob } from "@/lib/cron/qstash";
import { deleteStoredMedia, isOwnedMediaRef, type MediaDeletionOutcome } from "@/lib/storage/mediaCleanup";
import { findRefsInUse } from "@/lib/storage/referencedMedia";

const MAX_REFS_PER_DISPATCH = 500;

export function normalizeMediaRefs(
    refs: Iterable<unknown>,
    ownerId: string,
    sourceId?: string
): string[] {
    const seen = new Set<string>();
    for (const ref of refs) {
        if (typeof ref !== "string") continue;
        const trimmed = ref.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        if (!isOwnedMediaRef(trimmed, ownerId, sourceId)) continue;
        seen.add(trimmed);
        if (seen.size >= MAX_REFS_PER_DISPATCH) break;
    }
    return Array.from(seen);
}

export async function executeMediaDeletion(params: {
    refs: Iterable<unknown>;
    ownerId: string;
    sourceId?: string;
}): Promise<MediaDeletionOutcome & { removed: string[] }> {
    const refs = normalizeMediaRefs(params.refs, params.ownerId, params.sourceId);
    if (refs.length === 0) return { deleted: 0, failed: 0, removed: [] };

    try {
        const inUse = await findRefsInUse(refs, params.ownerId);
        const removable = refs.filter((ref) => !inUse.has(ref));
        if (removable.length === 0) return { deleted: 0, failed: 0, removed: [] };

        const outcome = await deleteStoredMedia(removable, [params.ownerId], params.sourceId);
        return { ...outcome, removed: outcome.failed === 0 ? removable : [] };
    } catch (error) {
        console.error("[MediaDeletion] Execution failed:", error);
        return { deleted: 0, failed: refs.length, removed: [] };
    }
}

/** Deletes now, or at `runAt`. A delayed deletion that can't be scheduled is dropped: a leftover file is safer than one deleted too early. */
export async function dispatchMediaDeletion(params: {
    refs: Iterable<unknown>;
    ownerId: string;
    sourceId?: string;
    runAt?: Date;
}): Promise<void> {
    const refs = normalizeMediaRefs(params.refs, params.ownerId, params.sourceId);
    if (refs.length === 0) return;

    const { ownerId, sourceId, runAt } = params;
    const scheduled = await scheduleQstashJob({ job: "delete-media", refs, ownerId, sourceId }, runAt ?? new Date()).catch((error) => {
        console.error("[MediaDeletion] Dispatch failed:", error);
        return null;
    });
    if (scheduled) return;
    if (runAt) console.error("[MediaDeletion] Delayed deletion wasn't scheduled, so these files stay in storage", { ownerId, refs });
    else await executeMediaDeletion({ refs, ownerId, sourceId });
}
