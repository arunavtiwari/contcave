import { describe, expect, it } from "vitest";

import { isSplitAlreadyDone, isSplitRejected } from "@/lib/cashfree/easySplit";

const refusal = (responseContext: Record<string, unknown>) =>
  Object.assign(new Error(`Cashfree Easy Split API Error: ${String(responseContext.message)}`), { rejected: true, responseContext });

describe("split outcomes", () => {
  it("reads an 'already split' refusal as an earlier send that went through", () => {
    expect(isSplitAlreadyDone(refusal({ message: "Split already exists for this order", code: "order_already_split" }))).toBe(true);
    expect(isSplitAlreadyDone(refusal({ message: "Order is already split" }))).toBe(true);
  });

  it("never reads other refusals, or the error prefix, as a sent payout", () => {
    expect(isSplitAlreadyDone(refusal({ message: "vendor inactive" }))).toBe(false);
    expect(isSplitAlreadyDone(refusal({ message: "Vendor already exists" }))).toBe(false);
    expect(isSplitRejected(refusal({ message: "vendor inactive" }))).toBe(true);
  });

  it("never reads an unknown outcome as done", () => {
    const timeout = Object.assign(new Error("Cashfree Easy Split API Error: split already exists"), { rejected: false, responseContext: { message: "split already exists" } });
    expect(isSplitAlreadyDone(timeout)).toBe(false);
    expect(isSplitAlreadyDone(new Error("socket hang up"))).toBe(false);
  });
});
