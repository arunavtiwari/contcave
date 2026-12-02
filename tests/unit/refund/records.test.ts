import { describe, expect, it } from "vitest";

import { creditNoteBatches, creditNoteRefundKey, nextRefundAttempt, REFUND_IDEMPOTENCY_KEY_PATTERN, refundCallOutcome, refundIdFor } from "@/lib/refund/records";

describe("refundCallOutcome (M3)", () => {
  it("undoes the claim only when Cashfree refused the refund", () => {
    expect(refundCallOutcome(Object.assign(new Error("Cashfree Refund API Error: amount exceeds"), { rejected: true }))).toBe("rejected");
  });

  it("keeps the claim when the outcome is unknown: timeouts, network failures and 5xx", () => {
    expect(refundCallOutcome(Object.assign(new Error("Cashfree Refund API Error: timeout of 30000ms exceeded"), { rejected: false }))).toBe("unknown");
    expect(refundCallOutcome(new Error("socket hang up"))).toBe("unknown");
    expect(refundCallOutcome("boom")).toBe("unknown");
  });

  it("reconciles a refund id Cashfree already has", () => {
    expect(refundCallOutcome(Object.assign(new Error("Cashfree Refund API Error: refund_id already exists"), { rejected: true }))).toBe("exists");
  });
});

describe("creditNoteRefundKey", () => {
  it("is the same for the same refunds in any order and differs for a refund of the same key settled later", () => {
    expect(creditNoteRefundKey(["b2", "a1"])).toBe(creditNoteRefundKey(["a1", "b2"]));
    expect(creditNoteRefundKey(["a1"])).not.toBe(creditNoteRefundKey(["b2"]));
    expect(creditNoteRefundKey(["a1"])).not.toBe(creditNoteRefundKey(["a1", "b2"]));
  });
});

describe("creditNoteBatches", () => {
  const refund = (id: string, refundKey: string, creditNoteKey: string | null = null) => ({ id, refundKey, creditNoteKey });

  it("groups refunds documented together by refund key and keys each group by its own refunds", () => {
    const batches = creditNoteBatches([refund("b2", "rf_a"), refund("a1", "rf_a"), refund("c3", "rf_b")]);
    expect(batches.map((batch) => [batch.creditNoteKey, batch.isNew, batch.refunds.map((item) => item.id)])).toEqual([
      ["a1+b2", true, ["b2", "a1"]],
      ["c3", true, ["c3"]],
    ]);
  });

  it("keeps the stored key on a retry, whichever siblings are undocumented now", () => {
    const retried = creditNoteBatches([refund("a1", "rf_a", "a1+b2"), refund("b2", "rf_a", "a1+b2"), refund("d4", "rf_a")]);
    expect(retried.map((batch) => [batch.creditNoteKey, batch.isNew, batch.refunds.map((item) => item.id)])).toEqual([
      ["a1+b2", false, ["a1", "b2"]],
      ["d4", true, ["d4"]],
    ]);
    expect(creditNoteBatches([refund("a1", "rf_a", "a1+b2")])).toEqual([{ creditNoteKey: "a1+b2", isNew: false, refunds: [refund("a1", "rf_a", "a1+b2")] }]);
  });
});

describe("refund ids", () => {
  it("fit Cashfree's 40-character limit with the longest refund key", () => {
    expect(refundIdFor("rf_gw0123456789", "0123456789abcdef01234567")).toHaveLength(40);
  });

  it("give each retry after a failed try its own id, still within 40 characters", () => {
    const transactionId = "0123456789abcdef01234567";
    expect(refundIdFor("rf_cx0123456789", transactionId, 0)).toBe(`rf_cx0123456789_${transactionId}`);
    expect(refundIdFor("rf_cx0123456789", transactionId, 1)).toBe(`rf_cx01234567r1_${transactionId}`);
    expect(refundIdFor("rf_cx0123456789", transactionId, 12)).toBe(`rf_cx0123456r12_${transactionId}`);
    const ids = [0, 1, 2, 10].map((attempt) => refundIdFor("rf_cx0123456789", transactionId, attempt));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length === 40)).toBe(true);
  });

  it("number the next try after the latest failed one", () => {
    expect(nextRefundAttempt([])).toBe(0);
    expect(nextRefundAttempt([{ attempt: null }])).toBe(1);
    expect(nextRefundAttempt([{ attempt: null }, { attempt: 1 }])).toBe(2);
  });

  it("accept a UUID made once per refund dialog", () => {
    expect(REFUND_IDEMPOTENCY_KEY_PATTERN.test(crypto.randomUUID())).toBe(true);
    expect(REFUND_IDEMPOTENCY_KEY_PATTERN.test("short")).toBe(false);
    expect(REFUND_IDEMPOTENCY_KEY_PATTERN.test("has spaces in it")).toBe(false);
  });
});
