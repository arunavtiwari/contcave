import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prismadb", () => ({ default: {} }));

const { requestExpiresAt } = await import("@/lib/reservation/service");

const createdAt = new Date("2026-12-22T06:00:00.000Z");

describe("requestExpiresAt", () => {
  it("gives the host 24 hours", () => {
    expect(requestExpiresAt({ createdAt, startDate: new Date("2026-12-28T00:00:00.000Z"), startTime: "10:00 AM" }))
      .toEqual(new Date("2026-12-23T06:00:00.000Z"));
  });

  it("ends at the session start when that comes first", () => {
    expect(requestExpiresAt({ createdAt, startDate: new Date("2026-12-22T00:00:00.000Z"), startTime: "6:00 PM" }))
      .toEqual(new Date("2026-12-22T12:30:00.000Z"));
  });

  it("falls back to 24 hours when the start time can't be read", () => {
    expect(requestExpiresAt({ createdAt, startDate: new Date("2026-12-22T00:00:00.000Z"), startTime: "" }))
      .toEqual(new Date("2026-12-23T06:00:00.000Z"));
  });
});
