import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { cfRefundState } from "@/lib/cashfree/cashfree";

describe("cfRefundState", () => {
  it.each([
    ["SUCCESS", "SUCCESS"],
    ["PENDING", "PENDING"],
    ["PENDING_APPROVAL", "PENDING"],
    ["ONHOLD", "PENDING"],
    [undefined, "PENDING"],
    ["CANCELLED", "FAILED"],
    ["REJECTED", "FAILED"],
    ["FAILED", "FAILED"],
  ])("%s is %s", (status, state) => {
    expect(cfRefundState(status)).toBe(state);
  });
});
