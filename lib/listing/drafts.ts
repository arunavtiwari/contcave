import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";

import { rawDate, rawRecords } from "@/lib/db/rawQuery";
import { UserFacingError } from "@/lib/errors";
import prisma from "@/lib/prismadb";
import { publicMediaKey } from "@/lib/storage/mediaCleanup";
import { dispatchMediaDeletion } from "@/lib/storage/mediaDeletion";
import { DAY_MS } from "@/lib/time";
import { objectIdSchema } from "@/schemas/common";
import type { ListingDraftInput } from "@/schemas/listingDraft";
import type { ListingDraft, ListingDraftSummary } from "@/types/listingDraft";

const ABANDONED_AFTER_DAYS = 90;
const DELETED_AFTER_MARK_DAYS = 30;
const MAX_DRAFTS_PER_RUN = 20;
const MAX_FILES_PER_RUN = 500;

const CHANGED_ELSEWHERE = "This draft was changed somewhere else. Reload the page to continue with the latest version.";

const isUniqueViolation = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export async function getListingDraft(userId: string): Promise<ListingDraft | null> {
  const draft = await prisma.listingDraft.findUnique({
    where: { userId },
    select: { listingId: true, step: true, values: true, revision: true },
  });
  return draft && { ...draft, values: draft.values as Record<string, unknown> };
}

/** Opening a draft marked for cleanup counts as using it, so the 90 days start again. */
export async function openListingDraft(userId: string): Promise<ListingDraft | null> {
  await prisma.listingDraft.updateMany({ where: { userId, cleanupMarkedAt: { not: null } }, data: { cleanupMarkedAt: null } });
  return getListingDraft(userId);
}

export async function getListingDraftSummary(userId: string): Promise<ListingDraftSummary | null> {
  const draft = await getListingDraft(userId);
  if (!draft) return null;
  const { title, locationValue, imageSrc } = draft.values;
  const cover = Array.isArray(imageSrc) ? imageSrc.find((ref) => typeof ref === "string" && ref.startsWith("https://")) : null;
  return {
    title: typeof title === "string" ? title : "",
    locationValue: typeof locationValue === "string" ? locationValue : "",
    cover: cover ?? null,
  };
}

/**
 * Saves over the revision the form last saw, so an old tab can't undo newer work from another
 * device. The same form may always save again, in case an earlier response never reached it.
 */
export async function saveListingDraft(userId: string, input: ListingDraftInput): Promise<{ revision: number }> {
  const { listingId, step, uploads, revision, editorId } = input;
  const values = input.values as Prisma.InputJsonObject;
  const existing = await prisma.listingDraft.findUnique({ where: { userId }, select: { uploads: true, revision: true } });

  if (!existing) {
    if (revision > 0) throw new UserFacingError(CHANGED_ELSEWHERE);
    try {
      return await prisma.listingDraft.create({ data: { userId, listingId, step, values, uploads, editorId }, select: { revision: true } });
    } catch (error) {
      if (isUniqueViolation(error)) throw new UserFacingError(CHANGED_ELSEWHERE);
      throw error;
    }
  }

  const { count } = await prisma.listingDraft.updateMany({
    where: { userId, listingId, revision: existing.revision, OR: [{ revision }, { editorId }] },
    data: {
      step,
      values,
      editorId,
      uploads: Array.from(new Set([...existing.uploads, ...uploads])),
      revision: existing.revision + 1,
    },
  });
  if (count === 0) throw new UserFacingError(CHANGED_ELSEWHERE);
  return { revision: existing.revision + 1 };
}

type StoredDraft = { userId: string; listingId: string; uploads: string[] };

/**
 * Deletes a draft, then its files a day later if nothing uses them by then. The wait covers a listing
 * still being created from this draft in another tab.
 */
async function removeDraft(draft: StoredDraft, unchangedSince: Prisma.ListingDraftWhereInput = {}): Promise<boolean> {
  const { userId, listingId } = draft;
  const { count } = await prisma.listingDraft.deleteMany({ where: { userId, listingId, ...unchangedSince } });
  if (count === 0) return false;

  await dispatchMediaDeletion({ refs: ownUploads(draft), ownerId: userId, runAt: new Date(Date.now() + DAY_MS) });
  return true;
}

function ownUploads({ userId, listingId, uploads }: StoredDraft): string[] {
  const folder = `users/${userId}/listings/${listingId}/`;
  return uploads.filter((ref) => publicMediaKey(ref)?.startsWith(folder));
}

export async function deleteListingDraft(userId: string, listingId: string): Promise<void> {
  const draft = await prisma.listingDraft.findUnique({ where: { userId }, select: { listingId: true, uploads: true } });
  if (draft?.listingId === listingId) await removeDraft({ userId, listingId, uploads: draft.uploads });
}

const rawIdSchema = z.object({ $oid: objectIdSchema }).transform(({ $oid }) => $oid);
const rawDateSchema = z.object({ $date: z.iso.datetime({ offset: true }) }).transform(({ $date }) => new Date($date));

const abandonedDraftSchema = z.object({
  _id: rawIdSchema,
  listingId: rawIdSchema,
  uploads: z.array(z.string()),
  revision: z.number().int(),
  updatedAt: rawDateSchema,
  cleanupMarkedAt: rawDateSchema.nullable().catch(null),
}).transform(({ _id, ...draft }) => ({ userId: _id, ...draft }));

type AbandonedDraft = z.infer<typeof abandonedDraftSchema>;
type CleanupResult = { id: string; status: "marked" | "deleted" | "skipped" };

const daysAfter = (date: Date, days: number) => date.getTime() + days * DAY_MS;

/** A mark counts only if it was made after the draft's own 90 days. Any other mark is replaced, which restarts the wait. */
const hasValidMark = ({ updatedAt, cleanupMarkedAt }: AbandonedDraft, now: Date) =>
  cleanupMarkedAt !== null && cleanupMarkedAt.getTime() >= daysAfter(updatedAt, ABANDONED_AFTER_DAYS) && cleanupMarkedAt <= now;

const isDueForDeletion = (draft: AbandonedDraft, now: Date) =>
  draft.cleanupMarkedAt !== null && hasValidMark(draft, now) && now.getTime() >= daysAfter(draft.cleanupMarkedAt, DELETED_AFTER_MARK_DAYS);

async function markForCleanup({ userId, revision, updatedAt }: AbandonedDraft, now: Date): Promise<boolean> {
  const { count } = await prisma.listingDraft.updateMany({
    where: { userId, revision, updatedAt },
    data: { cleanupMarkedAt: now, updatedAt },
  });
  return count > 0;
}

/**
 * Two steps, so one wrong run can't delete anything: a draft untouched for 90 days is marked, and a run
 * at least 30 days later deletes it if it's still untouched. The raw date filter matches only real dates
 * (Prisma's also matches null), and a record that doesn't parse is left alone. A run with unusually
 * much to delete stops before deleting anything.
 */
export async function cleanUpAbandonedDrafts(): Promise<CleanupResult[]> {
  const now = new Date();
  const cutoff = new Date(daysAfter(now, -ABANDONED_AFTER_DAYS));
  const records = rawRecords(await prisma.listingDraft.findRaw({
    filter: { updatedAt: { $lt: rawDate(cutoff) } },
    options: { projection: { listingId: 1, uploads: 1, revision: 1, updatedAt: 1, cleanupMarkedAt: 1 } },
  }));
  const abandoned = records.flatMap((record) => {
    const parsed = abandonedDraftSchema.safeParse(record);
    return parsed.success && parsed.data.updatedAt < cutoff ? [parsed.data] : [];
  });

  const due = abandoned.filter((draft) => isDueForDeletion(draft, now));
  const files = due.reduce((total, draft) => total + ownUploads(draft).length, 0);
  if (due.length > MAX_DRAFTS_PER_RUN || files > MAX_FILES_PER_RUN) {
    throw new Error(`Stopped without deleting anything: ${due.length} drafts with ${files} files were due, more than the limit of ${MAX_DRAFTS_PER_RUN} drafts or ${MAX_FILES_PER_RUN} files`);
  }

  const results: CleanupResult[] = [];
  for (const draft of abandoned) {
    const { listingId: id, revision, updatedAt, cleanupMarkedAt } = draft;
    if (isDueForDeletion(draft, now)) {
      results.push({ id, status: (await removeDraft(draft, { revision, updatedAt, cleanupMarkedAt })) ? "deleted" : "skipped" });
    } else if (!hasValidMark(draft, now)) {
      results.push({ id, status: (await markForCleanup(draft, now)) ? "marked" : "skipped" });
    }
  }
  return results;
}
