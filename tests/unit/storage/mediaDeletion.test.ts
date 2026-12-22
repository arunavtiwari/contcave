import { beforeEach, describe, expect, it, vi } from "vitest";

const { scheduleQstashJob, send, collectRefsInUseAnywhere } = vi.hoisted(() => ({
  scheduleQstashJob: vi.fn(),
  send: vi.fn(),
  collectRefsInUseAnywhere: vi.fn(),
}));

vi.mock("@/lib/cron/qstash", () => ({ scheduleQstashJob }));
vi.mock("@/lib/storage/r2", () => ({ r2: { send } }));
vi.mock("@/lib/storage/privateDocuments", () => ({
  getPrivateDocumentBucket: () => "private-bucket",
  privateDocumentKey: (ref: string) => (ref.startsWith("r2-private://") ? ref.slice("r2-private://".length) : null),
}));
vi.mock("@/lib/storage/referencedMedia", () => ({
  collectUserMediaRefs: async () => new Set<string>(),
  collectRefsInUseAnywhere,
}));

const { dispatchMediaDeletion, executeMediaDeletion, normalizeMediaRefs } = await import("@/lib/storage/mediaDeletion");

const OWNER = "a".repeat(24);
const ADMIN = "b".repeat(24);
const LISTING = "c".repeat(24);
const ownFile = `r2-private://users/${OWNER}/listings/${LISTING}/deed.pdf`;
const adminFile = `r2-private://users/${ADMIN}/listings/${LISTING}/deed.pdf`;

describe("media deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    send.mockResolvedValue({});
    collectRefsInUseAnywhere.mockResolvedValue(new Set());
  });

  it("never accepts invoices or other people's files", () => {
    const invoice = `r2-private://users/${OWNER}/billing/invoices/2026-27/x.pdf`;
    expect(normalizeMediaRefs([invoice, adminFile, ownFile], OWNER)).toEqual([ownFile]);
  });

  it("passes the listing on, so files an admin uploaded are deleted by the job too", async () => {
    scheduleQstashJob.mockResolvedValue({ messageId: "m" });
    await dispatchMediaDeletion({ refs: [adminFile], ownerId: OWNER, sourceId: LISTING });
    expect(scheduleQstashJob.mock.calls[0][0]).toEqual({ job: "delete-media", refs: [adminFile], ownerId: OWNER, sourceId: LISTING });
    expect(send).not.toHaveBeenCalled();
  });

  it("has finished deleting when the queue is unavailable", async () => {
    scheduleQstashJob.mockResolvedValue(null);
    await dispatchMediaDeletion({ refs: [ownFile], ownerId: OWNER });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps files that are still in use", async () => {
    collectRefsInUseAnywhere.mockResolvedValue(new Set([ownFile]));
    expect(await executeMediaDeletion({ refs: [ownFile], ownerId: OWNER })).toEqual({ deleted: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("counts files storage refused to delete as failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    send.mockResolvedValue({ Errors: [{ Key: "x", Code: "InternalError" }] });
    expect(await executeMediaDeletion({ refs: [ownFile], ownerId: OWNER })).toEqual({ deleted: 0, failed: 1 });
  });
});
