import { describe, expect, it } from "vitest";

import {
  chargeLinkOpenedAt,
  damageClaimDecisionStatus,
  damageClaimStatusLabel,
  damageProofContentType,
  isDamageProofFolder,
  isDamageProofRef,
  needsDamageApproval,
} from "@/lib/post-booking/damageClaim";

const RESERVATION = "a".repeat(24);
const UPLOADER = "b".repeat(24);
const FILE = "c".repeat(32);

describe("damage claims", () => {
  it("only V2 damage charges wait for approval", () => {
    expect(needsDamageApproval("DAMAGE", { invoiceFlow: "V2" })).toBe(true);
    expect(needsDamageApproval("DAMAGE", { invoiceFlow: "LEGACY" })).toBe(false);
    expect(needsDamageApproval("DAMAGE", { invoiceFlow: null })).toBe(false);
    expect(needsDamageApproval("SERVICE", { invoiceFlow: "V2" })).toBe(false);
  });

  it("an admin decides only a claim that is awaiting approval", () => {
    expect(damageClaimDecisionStatus("AWAITING_APPROVAL", "approve")).toBe("PENDING_PAYMENT");
    expect(damageClaimDecisionStatus("AWAITING_APPROVAL", "reject")).toBe("REJECTED");
    for (const status of ["PENDING_PAYMENT", "PAID", "CANCELLED", "REJECTED", "PAYMENT_REVIEW_REQUIRED"] as const) {
      expect(damageClaimDecisionStatus(status, "approve")).toBeNull();
      expect(damageClaimDecisionStatus(status, "reject")).toBeNull();
    }
  });

  it("the payment window starts at approval for a claim, at creation otherwise", () => {
    const createdAt = new Date("2026-12-01T10:00:00Z");
    const approvedAt = new Date("2026-12-02T10:00:00Z");
    expect(chargeLinkOpenedAt({ createdAt, approvedAt })).toBe(approvedAt);
    expect(chargeLinkOpenedAt({ createdAt, approvedAt: null })).toBe(createdAt);
    expect(chargeLinkOpenedAt({ createdAt })).toBe(createdAt);
  });

  it("accepts only a private proof the uploader put in this booking's folder", () => {
    const ref = `r2-private://users/${UPLOADER}/reservations/${RESERVATION}/damage-proof/${FILE}.pdf`;
    expect(isDamageProofRef(ref, UPLOADER, RESERVATION)).toBe(true);
    expect(isDamageProofRef(ref.replace(".pdf", ".jpg"), UPLOADER, RESERVATION)).toBe(true);
    expect(isDamageProofRef(ref, "d".repeat(24), RESERVATION)).toBe(false);
    expect(isDamageProofRef(ref, UPLOADER, "e".repeat(24))).toBe(false);
    expect(isDamageProofRef(ref.replace(".pdf", ".mp4"), UPLOADER, RESERVATION)).toBe(false);
    expect(isDamageProofRef(`https://assets.contcave.com/users/${UPLOADER}/reservations/${RESERVATION}/damage-proof/${FILE}.pdf`, UPLOADER, RESERVATION)).toBe(false);
    expect(isDamageProofRef(ref.replace(FILE, `../${FILE}`), UPLOADER, RESERVATION)).toBe(false);
  });

  it("recognises the proof folder and serves the proof with its own type", () => {
    expect(isDamageProofFolder(`reservations/${RESERVATION}/damage-proof`)).toBe(true);
    expect(isDamageProofFolder(`reservations/${RESERVATION}/other`)).toBe(false);
    expect(damageProofContentType("x.PDF")).toBe("application/pdf");
    expect(damageProofContentType("x.jpeg")).toBe("image/jpeg");
    expect(damageProofContentType("x.exe")).toBeNull();
  });

  it("tells the host where a claim stands", () => {
    expect(damageClaimStatusLabel({ status: "AWAITING_APPROVAL" })).toBe("Awaiting approval");
    expect(damageClaimStatusLabel({ status: "REJECTED", rejectedReason: "Quote is for a new lens" })).toBe("Rejected: Quote is for a new lens");
    expect(damageClaimStatusLabel({ status: "REJECTED", rejectedReason: null })).toBeNull();
    expect(damageClaimStatusLabel({ status: "PAID" })).toBeNull();
  });
});
