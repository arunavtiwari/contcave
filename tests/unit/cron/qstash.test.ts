import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { publishJSON } = vi.hoisted(() => ({ publishJSON: vi.fn() }));
vi.mock("@upstash/qstash", () => ({
  Client: class {
    publishJSON = publishJSON;
  },
}));

const { scheduleQstashJob } = await import("@/lib/cron/qstash");

const runAt = new Date("2026-12-22T10:00:00.000Z");
const publishedId = (call: number) => publishJSON.mock.calls[call][0].deduplicationId;

describe("scheduleQstashJob", () => {
  beforeEach(() => {
    publishJSON.mockReset().mockResolvedValue({ messageId: "m" });
    vi.stubEnv("QSTASH_TOKEN", "test-token");
    vi.stubEnv("QSTASH_DESTINATION_URL", "https://example.com/api/cron/qstash");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps two different media cleanups in the same second apart", async () => {
    await scheduleQstashJob({ job: "delete-media", ownerId: "o", refs: ["a"] }, runAt);
    await scheduleQstashJob({ job: "delete-media", ownerId: "o", refs: ["b"] }, runAt);
    await scheduleQstashJob({ job: "delete-media", ownerId: "o", refs: ["a"] }, runAt);
    expect(publishedId(0)).not.toBe(publishedId(1));
    expect(publishedId(0)).toBe(publishedId(2));
  });

  it("retries photo sizes less, so uploads can't use up the quota bookings need", async () => {
    await scheduleQstashJob({ job: "create-photo-sizes", photoKey: "users/u/a.jpg" }, runAt);
    await scheduleQstashJob({ job: "auto-complete", reservationId: "r1" }, runAt);
    expect(publishJSON.mock.calls.map(([message]) => message.retries)).toEqual([1, 5]);
  });

  it("collapses the same reservation job at the same time", async () => {
    await scheduleQstashJob({ job: "auto-complete", reservationId: "r1" }, runAt);
    expect(publishedId(0)).toBe(`contcave-auto-complete-r1-${runAt.getTime() / 1000}`);
  });
});
