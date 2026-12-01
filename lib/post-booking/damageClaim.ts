import type { AdditionalChargeStatus, AdditionalChargeType, InvoiceFlow } from "@prisma/client";

import { isV2 } from "@/lib/invoice/flow";

/** Bill or quote formats a studio can upload as proof of the cost of a loss. */
export const DAMAGE_PROOF_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const DAMAGE_PROOF_MAX_BYTES = 10 * 1024 * 1024;

const PROOF_EXTENSION_TYPES: Record<string, (typeof DAMAGE_PROOF_TYPES)[number]> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export type DamageClaimDecision = "approve" | "reject";

const DECISION_STATUS: Record<DamageClaimDecision, AdditionalChargeStatus> = {
  approve: "PENDING_PAYMENT",
  reject: "REJECTED",
};

/** Plan 12.7: on a V2 booking a damage charge is only at the actual cost, backed by a bill or quote, and an admin approves it before the customer is asked to pay. */
export function needsDamageApproval(type: AdditionalChargeType, reservation: { invoiceFlow?: InvoiceFlow | null }) {
  return type === "DAMAGE" && isV2(reservation);
}

/** Only a claim waiting for approval can be decided; approving opens the payment link, rejecting closes the claim. */
export function damageClaimDecisionStatus(current: AdditionalChargeStatus, decision: DamageClaimDecision): AdditionalChargeStatus | null {
  return current === "AWAITING_APPROVAL" ? DECISION_STATUS[decision] : null;
}

/** A charge's 24-hour payment window starts when its link is sent: at approval for a damage claim, else at creation. */
export function chargeLinkOpenedAt(charge: { createdAt: Date; approvedAt?: Date | null }) {
  return charge.approvedAt ?? charge.createdAt;
}

/** Upload folder under the uploader's own `users/{id}/` prefix (see the presign route). */
export const damageProofFolder = (reservationId: string) => `reservations/${reservationId}/damage-proof`;

const DAMAGE_PROOF_FOLDER_PATTERN = /^reservations\/[a-f\d]{24}\/damage-proof$/i;

export const isDamageProofFolder = (folder: string) => DAMAGE_PROOF_FOLDER_PATTERN.test(folder);

/** The proof must be a private object this uploader put in this booking's damage-proof folder. */
export function isDamageProofRef(ref: string, uploaderId: string, reservationId: string) {
  const prefix = `r2-private://users/${uploaderId}/${damageProofFolder(reservationId)}/`;
  if (!ref.startsWith(prefix)) return false;
  return /^[a-f\d]{32}\.(pdf|jpe?g|png|webp)$/i.test(ref.slice(prefix.length));
}

export function damageProofContentType(ref: string) {
  return PROOF_EXTENSION_TYPES[ref.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

type ClaimState = { status: AdditionalChargeStatus; rejectedReason?: string | null };

/** What the host sees on a V2 damage claim before it can be paid. */
export function damageClaimStatusLabel(claim: ClaimState) {
  if (claim.status === "AWAITING_APPROVAL") return "Awaiting approval";
  if (claim.status === "REJECTED" && claim.rejectedReason) return `Rejected: ${claim.rejectedReason}`;
  return null;
}
