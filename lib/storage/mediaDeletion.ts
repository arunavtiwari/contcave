import "server-only";

import { scheduleQstashJob } from "@/lib/cron/qstash";
import { deleteStoredMedia, isOwnedMediaRef, type MediaDeletionOutcome } from "@/lib/storage/mediaCleanup";
import { collectRefsInUseAnywhere, collectUserMediaRefs } from "@/lib/storage/referencedMedia";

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
}): Promise<MediaDeletionOutcome> {
    const refs = normalizeMediaRefs(params.refs, params.ownerId, params.sourceId);
    if (refs.length === 0) return { deleted: 0, failed: 0 };

    try {
        const [ownerRefs, usedAnywhere] = await Promise.all([
            collectUserMediaRefs(params.ownerId),
            collectRefsInUseAnywhere(refs),
        ]);
        const removable = refs.filter((ref) => !ownerRefs.has(ref) && !usedAnywhere.has(ref));
        if (removable.length === 0) return { deleted: 0, failed: 0 };

        return await deleteStoredMedia(removable, [params.ownerId], params.sourceId);
    } catch (error) {
        console.error("[MediaDeletion] Execution failed:", error);
        return { deleted: 0, failed: refs.length };
    }
}

export async function dispatchMediaDeletion(params: {
    refs: Iterable<unknown>;
    ownerId: string;
    sourceId?: string;
}): Promise<void> {
    const refs = normalizeMediaRefs(params.refs, params.ownerId, params.sourceId);
    if (refs.length === 0) return;

    const { ownerId, sourceId } = params;
    const scheduled = await scheduleQstashJob({ job: "delete-media", refs, ownerId, sourceId }, new Date()).catch((error) => {
        console.error("[MediaDeletion] Dispatch failed, executing fallback:", error);
        return null;
    });
    if (!scheduled) await executeMediaDeletion({ refs, ownerId, sourceId });
}
