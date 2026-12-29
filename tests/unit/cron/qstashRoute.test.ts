import { createHash, createHmac } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const { cleanUpAbandonedDrafts, executeMediaDeletion } = vi.hoisted(() => ({
  cleanUpAbandonedDrafts: vi.fn(),
  executeMediaDeletion: vi.fn(),
}));

vi.mock("@/lib/prismadb", () => ({ default: { maintenanceJobLog: { create: vi.fn() } } }));
vi.mock("@/lib/listing/drafts", () => ({ cleanUpAbandonedDrafts }));
vi.mock("@/lib/storage/mediaDeletion", () => ({ executeMediaDeletion, dispatchMediaDeletion: vi.fn() }));

vi.stubEnv("QSTASH_CURRENT_SIGNING_KEY", "current-key");
vi.stubEnv("QSTASH_NEXT_SIGNING_KEY", "next-key");
vi.stubEnv("QSTASH_DEV", "false");

const { POST } = await import("@/app/api/cron/qstash/route");

const URL = "https://contcave.com/api/cron/qstash";
const CLEANUP = JSON.stringify({ job: "listing-draft-cleanup" });
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function sign(body: string, key = "current-key", ageSeconds = 0) {
  const now = Math.floor(Date.now() / 1000) - ageSeconds;
  const hash = createHash("sha256").update(body).digest("base64url");
  const content = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: "Upstash", sub: URL, iat: now, nbf: now, exp: now + 300, jti: "1", body: hash })}`;
  return `${content}.${createHmac("sha256", key).update(content).digest("base64url")}`;
}

const call = (body: string, signature?: string) =>
  POST(new Request(URL, { method: "POST", body, headers: signature ? { "Upstash-Signature": signature } : {} }));

beforeEach(() => {
  cleanUpAbandonedDrafts.mockReset().mockResolvedValue([]);
  executeMediaDeletion.mockReset().mockResolvedValue({ deleted: 0, failed: 0, removed: [] });
});

describe("the job address", () => {
  it.each<[string, string | undefined]>([
    ["no signature", undefined],
    ["a made-up signature", "abc.def.ghi"],
    ["someone else's key", sign(CLEANUP, "wrong-key")],
    ["a signature for another job", sign(JSON.stringify({ job: "delete-media" }))],
    ["an expired signature", sign(CLEANUP, "current-key", 3_600)],
  ])("refuses %s and runs nothing", async (_name, signature) => {
    expect((await call(CLEANUP, signature)).status).toBe(401);
    expect(cleanUpAbandonedDrafts).not.toHaveBeenCalled();
    expect(executeMediaDeletion).not.toHaveBeenCalled();
  });

  it("runs the cleanup for a call QStash signed", async () => {
    expect((await call(CLEANUP, sign(CLEANUP))).status).toBe(200);
    expect(cleanUpAbandonedDrafts).toHaveBeenCalledTimes(1);
  });

  it("reports a stopped cleanup as failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    cleanUpAbandonedDrafts.mockRejectedValue(new Error("Stopped without deleting anything"));
    const response = await call(CLEANUP, sign(CLEANUP));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ success: false, error: "Stopped without deleting anything" });
  });
});
