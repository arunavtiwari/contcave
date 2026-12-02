import { type AdditionalCharge, AdditionalChargeType, type Listing, type PaymentDetails, Prisma, type Reservation, type User } from "@prisma/client";
import crypto from "crypto";
import { addDays } from "date-fns";

import { checkExtensionSlot, loadDayAvailability, parseTimeToMinutes } from "@/lib/availability";
import { checkExtensionWindow, dateKeyOf } from "@/lib/booking/dayAvailability";
import { requiresRecipientAddress } from "@/lib/booking/invoiceRecipient";
import { cfCreateOrder } from "@/lib/cashfree/cashfree";
import { scheduleQstashJob } from "@/lib/cron/qstash";
import { deliverableEmail } from "@/lib/email/placeholder";
import { sendDamageClaimRejectedOwner } from "@/lib/email/templates";
import { UserFacingError } from "@/lib/errors";
import { hasInvoiceRecipient, withInvoiceRecipient } from "@/lib/invoice/customerSnapshot";
import { isV2DamagePayment } from "@/lib/invoice/damageReceipt";
import { isV2 } from "@/lib/invoice/flow";
import { InvoiceService } from "@/lib/invoice/service";
import { autoCompleteDueAt } from "@/lib/maintenance/autoCompleteDue";
import { decryptOwnerGstProfile } from "@/lib/payment-details";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { payoutDueAfterCompletion } from "@/lib/payout/dueDate";
import { type PayoutReservation, type PayoutTransaction, transactionPayoutFields } from "@/lib/payout/transactionPayout";
import { gstOwnerFor } from "@/lib/payout/utils";
import { chargeLinkOpenedAt, damageClaimDecisionStatus, isDamageProofRef, needsDamageApproval } from "@/lib/post-booking/damageClaim";
import { extraHourRate } from "@/lib/pricing";
import prisma from "@/lib/prismadb";
import { reservationSlotRows } from "@/lib/reservation/slots";
import { canCreatePostBookingCharge, extensionClosedReason, isInvoiceEligible } from "@/lib/reservation/status";
import { formatReservationDate, parseReservationEndTimeForDate } from "@/lib/reservation/time";
import { asEndOfDayMinutes } from "@/lib/scheduling";
import { withTransientRetry } from "@/lib/transient-retry";
import { getValidatedBaseUrl } from "@/lib/utils";
import { WhatsappService } from "@/lib/whatsapp/service";

const TOKEN_BYTES = 32;
const EXTENSION_EXPIRY_MINUTES = 30;
const ADDITIONAL_CHARGE_EXPIRY_MS = 24 * 60 * 60 * 1000;
const MAX_PAYMENT_AMOUNT = 10_000_000;
const MINUTES_PER_DAY = 24 * 60;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const PAYMENT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type ChargeItem = {
  name: string;
  qty: number;
  unitPrice: number;
};

function tokenHash(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createPaymentToken() {
  const token = crypto.randomBytes(TOKEN_BYTES).toString("base64url");
  return { token, hash: tokenHash(token) };
}

function normalizePhone(phone?: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  const stripped = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  return stripped.length === 10 ? stripped : null;
}

function formatMinutesAsLabel(minutes: number) {
  const normalized = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  let hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  const period = hour >= 12 ? "PM" : "AM";
  hour = hour % 12 || 12;
  return `${hour}:${String(minute).padStart(2, "0")} ${period}`;
}

function endTimeForDate(date: Date, label: string) {
  const parsed = parseReservationEndTimeForDate(date, label);
  if (!parsed) throw new UserFacingError("Reservation end time is invalid");
  return parsed;
}

type PayoutBooking = PayoutReservation & { listing: { user: { paymentDetails: PaymentDetails | null } } };

async function getOwnerPayoutData(reservation: PayoutBooking, txn: PayoutTransaction, payoutDueAt?: Date): Promise<Prisma.TransactionUncheckedUpdateInput> {
  const ownerPaymentDetails = reservation.listing.user.paymentDetails;
  const fields = await transactionPayoutFields(prisma, {
    reservation,
    transaction: txn,
    legacyGstOwner: () => gstOwnerFor(decryptOwnerGstProfile(ownerPaymentDetails)),
  });
  return { ...fields, ...(payoutDueAt && ownerPaymentDetails ? { payoutDueAt } : {}) };
}

async function auditDamageClaim(adminId: string, chargeId: string, action: string, metadata: Prisma.InputJsonObject) {
  await prisma.auditLog.create({
    data: { userId: adminId, action, resource: "AdditionalCharge", resourceId: chargeId, metadata },
  }).catch((error) => {
    console.error("[PostBookingService] Damage claim audit log failed:", error);
  });
}

async function writeSystemMessage(reservationId: string, text: string, tx?: Prisma.TransactionClient) {
  const db = tx || prisma;
  await db.reservationChatMessage.create({
    data: { reservationId, kind: "SYSTEM", text },
  }).catch((error) => {
    console.error("[PostBookingService] Failed to write system message:", error);
  });
}

function sanitizeItems(items: unknown): ChargeItem[] {
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    throw new UserFacingError("Provide between 1 and 20 line items");
  }
  const normalized = items.map((item) => {
    const raw = item as Partial<ChargeItem>;
    const name = String(raw.name || "").trim();
    const qty = Number(raw.qty);
    const unitPrice = Number(raw.unitPrice);
    if (
      !name ||
      name.length > 80 ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > 100 ||
      !Number.isInteger(unitPrice) ||
      unitPrice < 1 ||
      unitPrice > MAX_PAYMENT_AMOUNT
    ) return null;
    return { name, qty, unitPrice };
  }).filter((item): item is ChargeItem => Boolean(item));

  if (normalized.length !== items.length) throw new UserFacingError("One or more line items are invalid");
  const total = normalized.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  if (!Number.isSafeInteger(total) || total > MAX_PAYMENT_AMOUNT) {
    throw new UserFacingError("Total charge exceeds the maximum payment amount");
  }
  return normalized;
}

function isUniqueConstraintError(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

async function paymentDocumentTarget(txnId: string) {
  const txn = await prisma.transaction.findUnique({
    where: { id: txnId },
    select: { purpose: true, metadata: true, reservation: { select: { status: true, cancelledAt: true, invoiceFlow: true } } },
  });
  if (!txn?.reservation) throw new Error("Payment has no reservation");
  return { reservation: txn.reservation, isV2Damage: isV2DamagePayment(txn.reservation, txn) };
}

/** A receipt for money received; a V2 damage charge gets its damage receipt (no GST) instead of a receipt voucher. */
async function sendReceiptDocument(txnId: string, isV2Damage: boolean) {
  if (isV2Damage) await PaymentVoucherService.sendDamageReceiptForTransaction(txnId);
  else await PaymentVoucherService.sendReceiptForTransaction(txnId);
}

async function sendPaymentDocument(txnId: string) {
  const { reservation, isV2Damage } = await paymentDocumentTarget(txnId);
  if (!isV2Damage && isInvoiceEligible(reservation)) {
    await InvoiceService.sendCustomerInvoice(txnId);
    return;
  }
  await sendReceiptDocument(txnId, isV2Damage);
}

async function sendReviewReceipt(txnId: string) {
  await paymentDocumentTarget(txnId).then(({ isV2Damage }) => sendReceiptDocument(txnId, isV2Damage)).catch((error) => {
    console.error("[PostBookingService] Receipt for payment under review failed:", error);
  });
}

export class PostBookingService {
  static async getExtensionAvailability(reservationId: string, ownerId: string, allowAdmin = false) {
    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { listing: true },
    });
    if (!reservation) throw new UserFacingError("Reservation not found", 404);
    if (reservation.listing.userId !== ownerId && !allowAdmin) throw new UserFacingError("Only the host can check extension availability", 403);
    if (reservation.status !== "CHECKED_IN") {
      return { maxDurationMinutes: 0, maxEndTime: reservation.endTime, reason: "Session is not checked in" };
    }
    const closedReason = extensionClosedReason({ ...reservation, v2: isV2(reservation) });
    if (closedReason) return { maxDurationMinutes: 0, maxEndTime: reservation.endTime, reason: closedReason };

    let maxDurationMinutes = 0;
    let maxEndTime = reservation.endTime;
    const oldEndMinutes = asEndOfDayMinutes(parseTimeToMinutes(reservation.endTime));
    if (!Number.isFinite(oldEndMinutes)) {
      return { maxDurationMinutes: 0, maxEndTime, reason: "Reservation end time is invalid" };
    }

    const day = await loadDayAvailability({
      listingId: reservation.listingId,
      date: dateKeyOf(reservation.startDate),
      excludeReservationId: reservation.id,
      includeCalendar: true,
    });
    const maxDuration = Math.min(12 * 60, Math.max(0, (day?.closesAt ?? 0) - oldEndMinutes));
    for (let duration = 30; day && duration <= maxDuration; duration += 30) {
      const requestedEndTime = formatMinutesAsLabel(oldEndMinutes + duration);
      const problem = checkExtensionWindow(day, {
        start: oldEndMinutes,
        end: oldEndMinutes + duration,
        setIds: reservation.setIds,
      });

      if (problem) {
        return { maxDurationMinutes, maxEndTime, reason: problem };
      }

      maxDurationMinutes = duration;
      maxEndTime = requestedEndTime;
    }

    return { maxDurationMinutes, maxEndTime, reason: null };
  }

  static async createExtensionRequest(params: {
    reservationId: string;
    ownerId: string;
    allowAdmin?: boolean;
    durationMinutes: number;
    extraAmount: number;
  }) {
    const durationMinutes = Math.round(Number(params.durationMinutes));
    const extraAmount = Math.round(Number(params.extraAmount));
    if (durationMinutes < 30 || durationMinutes % 30 !== 0) throw new UserFacingError("Extension duration must use 30-minute increments");
    if (extraAmount <= 0) throw new UserFacingError("Extension price must be greater than zero");
    if (!Number.isSafeInteger(extraAmount) || extraAmount > MAX_PAYMENT_AMOUNT) {
      throw new UserFacingError("Extension price exceeds the maximum payment amount");
    }

    const reservation = await prisma.reservation.findUnique({
      where: { id: params.reservationId },
      include: {
        user: true,
        listing: { include: { user: { include: { paymentDetails: true } } } },
      },
    });
    if (!reservation) throw new UserFacingError("Reservation not found", 404);
    if (reservation.listing.userId !== params.ownerId && !params.allowAdmin) throw new UserFacingError("Only the host can extend this session", 403);
    if (reservation.status !== "CHECKED_IN") throw new UserFacingError("Only checked-in sessions can be extended");
    const closedReason = extensionClosedReason({ ...reservation, v2: isV2(reservation) });
    if (closedReason) throw new UserFacingError(closedReason, 409);
    const pendingExtension = await prisma.extensionRequest.findFirst({
      where: { reservationId: reservation.id, status: "PENDING_PAYMENT", expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (pendingExtension) throw new UserFacingError("A pending extension payment already exists for this session", 409);

    const oldEndMinutes = asEndOfDayMinutes(parseTimeToMinutes(reservation.endTime));
    if (!Number.isFinite(oldEndMinutes)) throw new UserFacingError("Reservation end time is invalid");
    if (oldEndMinutes + durationMinutes > MINUTES_PER_DAY) {
      throw new UserFacingError("Extensions cannot continue past midnight on the booking date");
    }
    const requestedEndTime = formatMinutesAsLabel(oldEndMinutes + durationMinutes);

    const slotProblem = await checkExtensionSlot({
      listingId: reservation.listingId,
      date: dateKeyOf(reservation.startDate),
      startTime: reservation.endTime,
      endTime: requestedEndTime,
      setIds: reservation.setIds,
      excludeReservationId: reservation.id,
      includeCalendar: true,
    });
    if (slotProblem) {
      throw new UserFacingError(slotProblem, 409);
    }

    const customerPhone = normalizePhone(reservation.user.phone);
    if (!customerPhone) throw new UserFacingError("Customer must have a valid phone number before creating a payment link");

    const { token, hash } = createPaymentToken();
    const expiresAt = new Date(Date.now() + EXTENSION_EXPIRY_MINUTES * 60 * 1000);
    const appUrl = getValidatedBaseUrl();
    const tId = `ext_${crypto.randomBytes(10).toString("hex")}`;

    const created = await prisma.$transaction(async (tx) => {
      // Touch the reservation so concurrent extension attempts contend on the same document.
      await tx.reservation.update({
        where: { id: reservation.id },
        data: { extensionNudgeSentAt: reservation.extensionNudgeSentAt },
      });
      const concurrentExtension = await tx.extensionRequest.findFirst({
        where: {
          reservationId: reservation.id,
          status: "PENDING_PAYMENT",
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (concurrentExtension) {
        throw new UserFacingError("A pending extension payment already exists for this session", 409);
      }

      const extension = await tx.extensionRequest.create({
        data: {
          reservationId: reservation.id,
          durationMinutes,
          oldEndTime: reservation.endTime,
          requestedEndTime,
          extraAmount,
          listingRateAtTime: extraHourRate(reservation.listing) || null,
          paymentTokenHash: hash,
          expiresAt,
        },
      });

      const txn = await tx.transaction.create({
        data: {
          userId: reservation.userId,
          reservationId: reservation.id,
          listingId: reservation.listingId,
          bookingId: reservation.bookingId,
          amount: extraAmount,
          status: "PENDING",
          purpose: "EXTENSION",
          extensionRequestId: extension.id,
          description: "Session extension",
          paymentMethod: "Cashfree",
          cfTxnRef: tId,
          metadata: {
            reservationId: reservation.id,
            extensionRequestId: extension.id,
            durationMinutes,
            oldEndTime: reservation.endTime,
            requestedEndTime,
          },
        },
      });

      return { extension, txn };
    });

    let order;
    try {
      order = await cfCreateOrder({
        transaction_id: tId,
        order_amount: extraAmount,
        customer_id: reservation.userId,
        return_url: `${appUrl}/api/payments/cashfree/return?tid={transaction_id}`,
        notify_url: `${appUrl}/api/payments/cashfree/webhook`,
        customer_name: reservation.user.name || "Customer",
        customer_email: deliverableEmail(reservation.user.email) || undefined,
        customer_phone: customerPhone,
        expires_at: expiresAt,
      });
    } catch (error) {
      await prisma.$transaction(async (tx) => {
        await tx.extensionRequest.update({ where: { id: created.extension.id }, data: { status: "CANCELLED", cancelledAt: new Date(), failureReason: "Payment provider order creation failed" } });
        await tx.transaction.update({ where: { id: created.txn.id }, data: { status: "FAILED", description: "Payment provider order creation failed" } });
        await writeSystemMessage(reservation.id, "The extension payment link could not be created. Please try again.", tx);
      });
      throw error;
    }

    try {
      await prisma.$transaction(async (tx) => {
        await tx.extensionRequest.update({
          where: { id: created.extension.id },
          data: { cfOrderId: order.order_id },
        });
        await tx.transaction.update({
          where: { id: created.txn.id },
          data: { cfOrderId: order.order_id, cfPaymentSessionId: order.payment_session_id },
        });
        await writeSystemMessage(reservation.id, `Host requested a ${durationMinutes}-minute extension for Rs. ${extraAmount}.`, tx);
      });
    } catch (error) {
      await prisma.$transaction(async (tx) => {
        await tx.extensionRequest.updateMany({
          where: { id: created.extension.id, status: "PENDING_PAYMENT" },
          data: { status: "CANCELLED", cancelledAt: new Date(), failureReason: "Payment session could not be saved" },
        });
        await tx.transaction.updateMany({
          where: { id: created.txn.id, status: "PENDING" },
          data: { status: "FAILED", description: "Payment session could not be saved" },
        });
      }).catch((cleanupError) => {
        console.error("[PostBookingService] Extension persistence cleanup failed:", cleanupError);
      });
      throw error;
    }

    await scheduleQstashJob({ job: "extension-expiry", extensionId: created.extension.id }, expiresAt);

    await WhatsappService.sendExtensionPaymentCustomer(customerPhone, {
      customerName: reservation.user.name || "Customer",
      listingTitle: reservation.listing.title,
      duration: `${durationMinutes} minutes`,
      amount: `Rs. ${extraAmount}`,
      paymentUrl: `${appUrl}/pay/ext/${created.extension.id}?token=${encodeURIComponent(token)}`,
      idempotencyKey: `extension_payment_${created.extension.id}`,
    }).catch((error) => {
      console.error("[PostBookingService] Extension WhatsApp payment link failed:", error);
    });

    return {
      id: created.extension.id,
      token,
      paymentUrl: `${appUrl}/pay/ext/${created.extension.id}?token=${encodeURIComponent(token)}`,
    };
  }

  static async createAdditionalCharge(params: {
    reservationId: string;
    ownerId: string;
    allowAdmin?: boolean;
    type: AdditionalChargeType;
    items: unknown;
    note?: string;
    proofDocumentRef?: string;
  }) {
    const items = sanitizeItems(params.items);
    const totalAmount = items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
    const note = params.note?.trim().slice(0, 500) || null;
    if (params.type === "DAMAGE" && !note) throw new UserFacingError("Damage charges require a note");

    const reservation = await prisma.reservation.findUnique({
      where: { id: params.reservationId },
      include: { user: true, listing: true },
    });
    if (!reservation) throw new UserFacingError("Reservation not found", 404);
    if (reservation.listing.userId !== params.ownerId && !params.allowAdmin) throw new UserFacingError("Only the host can add charges", 403);
    if (!canCreatePostBookingCharge({ status: reservation.status, completedAt: reservation.completedAt })) {
      throw new UserFacingError("Charges can only be added during a checked-in session or within 24 hours after completion");
    }

    const customerPhone = normalizePhone(reservation.user.phone);
    if (!customerPhone) throw new UserFacingError("Customer must have a valid phone number before creating a payment link");

    const chargeData = {
      reservationId: reservation.id,
      type: params.type,
      items: items as unknown as Prisma.InputJsonValue,
      totalAmount,
      note,
    };

    if (needsDamageApproval(params.type, reservation)) {
      const proofDocumentRef = params.proofDocumentRef?.trim() || "";
      if (!isDamageProofRef(proofDocumentRef, params.ownerId, reservation.id)) {
        throw new UserFacingError("Upload the bill or quote for the damage");
      }
      const claim = await prisma.additionalCharge.create({
        data: { ...chargeData, status: "AWAITING_APPROVAL", proofDocumentRef },
      });
      return { id: claim.id, status: claim.status };
    }

    return await this.openChargePayment({
      reservation,
      customerPhone,
      failureMessage: "The additional payment link could not be created. Please try again.",
      onLinkFailed: { status: "CANCELLED", cancelledAt: new Date() },
      claim: (tx, paymentTokenHash) => tx.additionalCharge.create({ data: { ...chargeData, paymentTokenHash } }),
    });
  }

  /** Plan 12.7: an admin approves a V2 damage claim after checking the studio's bill or quote; only then is the customer sent the payment link. */
  static async approveDamageClaim(chargeId: string, adminId: string) {
    const charge = await prisma.additionalCharge.findUnique({
      where: { id: chargeId },
      include: { reservation: { include: { user: true, listing: true } } },
    });
    if (!charge || charge.type !== "DAMAGE") throw new UserFacingError("Damage claim not found", 404);
    if (!damageClaimDecisionStatus(charge.status, "approve")) throw new UserFacingError("Only claims awaiting approval can be approved", 409);
    const customerPhone = normalizePhone(charge.reservation.user.phone);
    if (!customerPhone) throw new UserFacingError("Customer must have a valid phone number before creating a payment link");

    const link = await this.openChargePayment({
      reservation: charge.reservation,
      customerPhone,
      failureMessage: null,
      onLinkFailed: { status: "AWAITING_APPROVAL", approvedAt: null, approvedById: null, paymentTokenHash: null },
      claim: async (tx, paymentTokenHash) => {
        const approved = await tx.additionalCharge.updateMany({
          where: { id: charge.id, status: "AWAITING_APPROVAL" },
          data: { status: "PENDING_PAYMENT", approvedAt: new Date(), approvedById: adminId, paymentTokenHash },
        });
        if (approved.count !== 1) throw new UserFacingError("This claim was already decided. Refresh and try again.", 409);
        return await tx.additionalCharge.findUniqueOrThrow({ where: { id: charge.id } });
      },
    });
    await auditDamageClaim(adminId, charge.id, "DAMAGE_CLAIM_APPROVED", { amount: charge.totalAmount });
    return link;
  }

  static async rejectDamageClaim(chargeId: string, adminId: string, reason: string) {
    const rejectedReason = reason.trim().slice(0, 500);
    if (!rejectedReason) throw new UserFacingError("Give a reason for rejecting the claim");
    const charge = await prisma.additionalCharge.findUnique({
      where: { id: chargeId },
      include: { reservation: { include: { listing: { include: { user: { select: { name: true, email: true } } } } } } },
    });
    if (!charge || charge.type !== "DAMAGE") throw new UserFacingError("Damage claim not found", 404);
    const rejected = await prisma.additionalCharge.updateMany({
      where: { id: charge.id, status: "AWAITING_APPROVAL" },
      data: { status: damageClaimDecisionStatus(charge.status, "reject") ?? "REJECTED", rejectedAt: new Date(), rejectedReason },
    });
    if (rejected.count !== 1) throw new UserFacingError("Only claims awaiting approval can be rejected", 409);
    await auditDamageClaim(adminId, charge.id, "DAMAGE_CLAIM_REJECTED", { reason: rejectedReason });

    const host = charge.reservation.listing.user;
    const hostEmail = deliverableEmail(host.email);
    if (hostEmail) {
      await sendDamageClaimRejectedOwner(hostEmail, {
        ownerName: host.name || "there",
        listingTitle: charge.reservation.listing.title,
        bookingId: charge.reservation.bookingId,
        bookingDate: formatReservationDate(charge.reservation.startDate),
        amount: charge.totalAmount,
        reason: rejectedReason,
      }).catch((error) => {
        console.error("[PostBookingService] Damage claim rejection email failed:", error);
      });
    }
  }

  /** Creates or claims the charge with a payment token, opens its Cashfree order and sends the customer the link. */
  private static async openChargePayment(params: {
    reservation: Reservation & { user: User; listing: Listing };
    customerPhone: string;
    failureMessage: string | null;
    onLinkFailed: Prisma.AdditionalChargeUncheckedUpdateManyInput;
    claim: (tx: Prisma.TransactionClient, paymentTokenHash: string) => Promise<AdditionalCharge>;
  }) {
    const { reservation, customerPhone } = params;
    const { token, hash } = createPaymentToken();
    const appUrl = getValidatedBaseUrl();
    const tId = `chg_${crypto.randomBytes(10).toString("hex")}`;

    const created = await prisma.$transaction(async (tx) => {
      const charge = await params.claim(tx, hash);
      const txn = await tx.transaction.create({
        data: {
          userId: reservation.userId,
          reservationId: reservation.id,
          listingId: reservation.listingId,
          bookingId: reservation.bookingId,
          amount: charge.totalAmount,
          status: "PENDING",
          purpose: "ADDITIONAL_CHARGE",
          additionalChargeId: charge.id,
          description: charge.type === "DAMAGE" ? "Damage charge" : "Additional service charge",
          paymentMethod: "Cashfree",
          cfTxnRef: tId,
          metadata: {
            reservationId: reservation.id,
            additionalChargeId: charge.id,
            type: charge.type,
            items: charge.items,
          } as Prisma.InputJsonObject,
        },
      });
      return { charge, txn };
    });
    const { charge } = created;
    const expiresAt = new Date(chargeLinkOpenedAt(charge).getTime() + ADDITIONAL_CHARGE_EXPIRY_MS);
    const linkFailed = async (failureReason: string) => {
      await prisma.$transaction(async (tx) => {
        await tx.additionalCharge.updateMany({
          where: { id: charge.id, status: "PENDING_PAYMENT" },
          data: { ...params.onLinkFailed, failureReason },
        });
        await tx.transaction.updateMany({
          where: { id: created.txn.id, status: "PENDING" },
          data: { status: "FAILED", description: failureReason },
        });
        if (params.failureMessage) await writeSystemMessage(reservation.id, params.failureMessage, tx);
      });
    };

    let order;
    try {
      order = await cfCreateOrder({
        transaction_id: tId,
        order_amount: charge.totalAmount,
        customer_id: reservation.userId,
        return_url: `${appUrl}/api/payments/cashfree/return?tid={transaction_id}`,
        notify_url: `${appUrl}/api/payments/cashfree/webhook`,
        customer_name: reservation.user.name || "Customer",
        customer_email: deliverableEmail(reservation.user.email) || undefined,
        customer_phone: customerPhone,
        expires_at: expiresAt,
      });
    } catch (error) {
      await linkFailed("Payment provider order creation failed");
      throw error;
    }

    try {
      await prisma.$transaction(async (tx) => {
        await tx.additionalCharge.update({
          where: { id: charge.id },
          data: { cfOrderId: order.order_id },
        });
        await tx.transaction.update({
          where: { id: created.txn.id },
          data: { cfOrderId: order.order_id, cfPaymentSessionId: order.payment_session_id },
        });
        await writeSystemMessage(reservation.id, `Host sent a ${charge.type === "DAMAGE" ? "damage" : "service"} charge for Rs. ${charge.totalAmount}.`, tx);
      });
    } catch (error) {
      await linkFailed("Payment session could not be saved").catch((cleanupError) => {
        console.error("[PostBookingService] Charge persistence cleanup failed:", cleanupError);
      });
      throw error;
    }

    await scheduleQstashJob({ job: "additional-charge-expiry", chargeId: charge.id }, expiresAt);

    const paymentUrl = `${appUrl}/pay/charge/${charge.id}?token=${encodeURIComponent(token)}`;
    await WhatsappService.sendAdditionalChargePaymentCustomer(customerPhone, {
      customerName: reservation.user.name || "Customer",
      listingTitle: reservation.listing.title,
      chargeType: charge.type === "DAMAGE" ? "damage" : "service",
      amount: `Rs. ${charge.totalAmount}`,
      paymentUrl,
      idempotencyKey: `charge_payment_${charge.id}`,
    }).catch((error) => {
      console.error("[PostBookingService] Charge WhatsApp payment link failed:", error);
    });

    return {
      id: charge.id,
      status: charge.status,
      token,
      paymentUrl,
      paymentSessionId: order.payment_session_id,
      mode: (process.env.CASHFREE_ENV || "SANDBOX").toLowerCase() === "production" ? "production" : "sandbox",
    };
  }

  static async cancelExtensionRequest(extensionId: string, ownerId: string, allowAdmin = false) {
    const extension = await prisma.extensionRequest.findUnique({
      where: { id: extensionId },
      include: { reservation: { include: { listing: true } } },
    });
    if (!extension) throw new UserFacingError("Extension request not found", 404);
    if (extension.reservation.listing.userId !== ownerId && !allowAdmin) throw new UserFacingError("Only the host can cancel this extension", 403);
    if (extension.status !== "PENDING_PAYMENT") throw new UserFacingError("Only pending extension requests can be cancelled", 409);
    const cancelled = await prisma.$transaction(async (tx) => {
      const update = await tx.extensionRequest.updateMany({
        where: { id: extensionId, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      if (update.count !== 1) return false;
      await tx.transaction.updateMany({
        where: { extensionRequestId: extensionId, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      await writeSystemMessage(extension.reservationId, "Host cancelled the pending extension request.", tx);
      return true;
    });
    if (!cancelled) throw new UserFacingError("The extension status changed while it was being cancelled. Please refresh and try again.", 409);
  }

  static async cancelAdditionalCharge(chargeId: string, ownerId: string, allowAdmin = false) {
    const charge = await prisma.additionalCharge.findUnique({
      where: { id: chargeId },
      include: { reservation: { include: { listing: true } } },
    });
    if (!charge) throw new UserFacingError("Charge not found", 404);
    if (charge.reservation.listing.userId !== ownerId && !allowAdmin) throw new UserFacingError("Only the host can cancel this charge", 403);
    if (charge.status !== "PENDING_PAYMENT" && charge.status !== "AWAITING_APPROVAL") throw new UserFacingError("Only pending charges can be cancelled", 409);
    const cancelled = await prisma.$transaction(async (tx) => {
      const update = await tx.additionalCharge.updateMany({
        where: { id: chargeId, status: charge.status },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      if (update.count !== 1) return false;
      await tx.transaction.updateMany({
        where: { additionalChargeId: chargeId, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      if (charge.status === "PENDING_PAYMENT") await writeSystemMessage(charge.reservationId, "Host cancelled the pending charge.", tx);
      return true;
    });
    if (!cancelled) throw new UserFacingError("The charge status changed while it was being cancelled. Please refresh and try again.", 409);
  }

  static async updateAdditionalCharge(params: {
    chargeId: string;
    ownerId: string;
    allowAdmin?: boolean;
    items: unknown;
    note?: string;
  }) {
    const items = sanitizeItems(params.items);
    const totalAmount = items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
    const charge = await prisma.additionalCharge.findUnique({
      where: { id: params.chargeId },
      include: { reservation: { include: { listing: true } } },
    });
    if (!charge) throw new UserFacingError("Charge not found", 404);
    if (charge.reservation.listing.userId !== params.ownerId && !params.allowAdmin) {
      throw new UserFacingError("Only the host can edit this charge", 403);
    }
    if (charge.status !== "PENDING_PAYMENT") throw new UserFacingError("Only pending charges can be edited", 409);
    if (charge.cfOrderId) throw new UserFacingError("This charge already has a payment link. Cancel it and create a new charge to change the amount.", 409);
    const note = params.note?.trim().slice(0, 500) || charge.note || null;
    if (charge.type === "DAMAGE" && !note) throw new UserFacingError("Damage charges require a note");

    await prisma.$transaction(async (tx) => {
      await tx.additionalCharge.update({
        where: { id: params.chargeId },
        data: { items: items as unknown as Prisma.InputJsonValue, totalAmount, note },
      });
      await tx.transaction.updateMany({
        where: { additionalChargeId: params.chargeId, status: "PENDING" },
        data: {
          amount: totalAmount,
          metadata: { reservationId: charge.reservationId, additionalChargeId: charge.id, type: charge.type, items },
        },
      });
      await writeSystemMessage(charge.reservationId, `Host updated the pending ${charge.type === "DAMAGE" ? "damage" : "service"} charge to Rs. ${totalAmount}.`, tx);
    });
  }

  static async rejectAdditionalChargeByToken(chargeId: string, token: string) {
    if (!OBJECT_ID_PATTERN.test(chargeId) || !PAYMENT_TOKEN_PATTERN.test(token)) {
      throw new UserFacingError("Invalid payment link", 400);
    }
    const charge = await prisma.additionalCharge.findFirst({
      where: { id: chargeId, paymentTokenHash: tokenHash(token) },
      include: { reservation: true },
    });
    if (!charge) throw new UserFacingError("Charge not found", 404);
    if (await this.expireAdditionalChargeIfNeeded(charge)) {
      throw new UserFacingError("This charge payment link has expired", 410);
    }
    if (charge.status !== "PENDING_PAYMENT") throw new UserFacingError("Only pending charges can be rejected", 409);
    const rejected = await prisma.$transaction(async (tx) => {
      const rejectionUpdate = await tx.additionalCharge.updateMany({
        where: { id: chargeId, status: "PENDING_PAYMENT" },
        data: { status: "REJECTED", rejectedAt: new Date() },
      });
      if (rejectionUpdate.count !== 1) return false;
      await tx.transaction.updateMany({
        where: { additionalChargeId: chargeId, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      await writeSystemMessage(charge.reservationId, "Customer rejected the pending charge.", tx);
      return true;
    });
    if (!rejected) throw new UserFacingError("The charge status changed while it was being rejected. Please refresh and try again.", 409);
  }

  private static async markExtensionPaymentReview(params: {
    extensionId: string;
    reservationId: string;
    txnId: string;
    cfPaymentId?: string;
    reason: string;
  }) {
    const markedForReview = await prisma.$transaction(async (tx) => {
      const extensionUpdate = await tx.extensionRequest.updateMany({
        where: { id: params.extensionId, status: { not: "PAID" } },
        data: {
          status: "PAYMENT_REVIEW_REQUIRED",
          cfPaymentId: params.cfPaymentId,
          paidAt: new Date(),
          failureReason: params.reason,
        },
      });
      if (extensionUpdate.count !== 1) return false;
      await tx.transaction.update({
        where: { id: params.txnId },
        data: { status: "SUCCESS", cfPaymentId: params.cfPaymentId, payoutDueAt: null },
      });
      await writeSystemMessage(params.reservationId, "Extension payment needs admin review before it can be applied.", tx);
      return true;
    });
    if (markedForReview) await sendReviewReceipt(params.txnId);
  }

  private static async markChargePaymentReview(params: {
    chargeId: string;
    reservationId: string;
    txnId: string;
    cfPaymentId?: string;
    reason: string;
  }) {
    const markedForReview = await prisma.$transaction(async (tx) => {
      const chargeUpdate = await tx.additionalCharge.updateMany({
        where: { id: params.chargeId, status: { not: "PAID" } },
        data: {
          status: "PAYMENT_REVIEW_REQUIRED",
          cfPaymentId: params.cfPaymentId,
          paidAt: new Date(),
          failureReason: params.reason,
        },
      });
      if (chargeUpdate.count !== 1) return false;
      await tx.transaction.update({
        where: { id: params.txnId },
        data: { status: "SUCCESS", cfPaymentId: params.cfPaymentId, payoutDueAt: null },
      });
      await writeSystemMessage(params.reservationId, `Charge payment needs admin review: ${params.reason}`, tx);
      return true;
    });
    if (markedForReview) await sendReviewReceipt(params.txnId);
  }

  static async markExtensionPaymentFailed(txnId: string, reason = "Payment failed", cfPaymentId?: string) {
    const txn = await prisma.transaction.findUnique({
      where: { id: txnId },
      select: { status: true, extensionRequestId: true, reservationId: true },
    });
    const extensionRequestId = txn?.extensionRequestId;
    const reservationId = txn?.reservationId;
    if (!extensionRequestId || !reservationId || txn.status === "SUCCESS") return;

    await prisma.$transaction(async (tx) => {
      const extensionUpdate = await tx.extensionRequest.updateMany({
        where: { id: extensionRequestId, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED", cancelledAt: new Date(), failureReason: reason.slice(0, 500), cfPaymentId },
      });
      const transactionUpdate = await tx.transaction.updateMany({
        where: { id: txnId, status: "PENDING" },
        data: { status: "FAILED", cfPaymentId, description: reason.slice(0, 500) },
      });
      if (extensionUpdate.count > 0 || transactionUpdate.count > 0) {
        await writeSystemMessage(reservationId, "The extension payment did not complete.", tx);
      }
    });

  }

  static async markAdditionalChargePaymentFailed(txnId: string, reason = "Payment failed", cfPaymentId?: string) {
    const txn = await prisma.transaction.findUnique({
      where: { id: txnId },
      select: { status: true, additionalChargeId: true, reservationId: true },
    });
    const additionalChargeId = txn?.additionalChargeId;
    const reservationId = txn?.reservationId;
    if (!additionalChargeId || !reservationId || txn.status === "SUCCESS") return;

    await prisma.$transaction(async (tx) => {
      const chargeUpdate = await tx.additionalCharge.updateMany({
        where: { id: additionalChargeId, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED", cancelledAt: new Date(), failureReason: reason.slice(0, 500), cfPaymentId },
      });
      const transactionUpdate = await tx.transaction.updateMany({
        where: { id: txnId, status: "PENDING" },
        data: { status: "FAILED", cfPaymentId, description: reason.slice(0, 500) },
      });
      if (chargeUpdate.count > 0 || transactionUpdate.count > 0) {
        await writeSystemMessage(reservationId, "The additional payment did not complete.", tx);
      }
    });
  }

  static async applyExtensionPayment(txnId: string, cfPaymentId?: string) {
    await withTransientRetry(() => this.applyExtensionPaymentOnce(txnId, cfPaymentId));
  }

  private static async applyExtensionPaymentOnce(txnId: string, cfPaymentId?: string) {
    const txn = await prisma.transaction.findUnique({
      where: { id: txnId },
      include: {
        extensionRequest: {
          include: {
            reservation: {
              include: {
                listing: { include: { user: { include: { paymentDetails: true } } } },
              },
            },
          },
        },
      },
    });
    const extension = txn?.extensionRequest;
    const reservation = extension?.reservation;
    if (!txn || !extension || !reservation) return;
    if (extension.status === "PAID") {
      await sendPaymentDocument(txn.id).catch((error) => {
        console.error("[PostBookingService] Extension payment document recovery failed:", error);
      });
      return;
    }
    if (extension.status !== "PENDING_PAYMENT") {
      await this.markExtensionPaymentReview({
        extensionId: extension.id,
        reservationId: reservation.id,
        txnId: txn.id,
        cfPaymentId,
        reason: `Payment arrived after extension request status changed to ${extension.status}`,
      });
      return;
    }

    const slotProblem = await checkExtensionSlot({
      listingId: reservation.listingId,
      date: dateKeyOf(reservation.startDate),
      startTime: extension.oldEndTime,
      endTime: extension.requestedEndTime,
      setIds: reservation.setIds,
      excludeReservationId: reservation.id,
    });

    if (slotProblem || reservation.status !== "CHECKED_IN") {
      await this.markExtensionPaymentReview({
        extensionId: extension.id,
        reservationId: reservation.id,
        txnId: txn.id,
        cfPaymentId,
        reason: slotProblem ?? "Reservation is no longer checked in",
      });
      return;
    }

    const rows = reservationSlotRows({
      listingId: reservation.listingId,
      reservationId: reservation.id,
      startDate: reservation.startDate,
      startTime: extension.oldEndTime,
      endTime: extension.requestedEndTime,
      setIds: reservation.setIds,
    });
    if (!rows) throw new UserFacingError("Extensions must end on the same booking date");

    const payoutData = await getOwnerPayoutData(reservation, txn);
    try {
      const applied = await prisma.$transaction(async (tx) => {
      const extensionUpdate = await tx.extensionRequest.updateMany({
        where: { id: extension.id, status: "PENDING_PAYMENT" },
        data: {
          status: "PAID",
          cfPaymentId,
          paidAt: new Date(),
          appliedAt: new Date(),
        },
      });
      if (extensionUpdate.count !== 1) return "already-claimed" as const;

      const reservationUpdate = await tx.reservation.updateMany({
        where: {
          id: reservation.id,
          status: "CHECKED_IN",
          endTime: extension.oldEndTime,
        },
        data: {
          endTime: extension.requestedEndTime,
          extensionNudgeSentAt: null,
        },
      });
      if (reservationUpdate.count !== 1) throw new Error("The session end time changed before the extension payment was applied");

      if (rows.length > 0) {
        await tx.reservationSlot.createMany({ data: rows });
      }
      await tx.transaction.update({
        where: { id: txn.id },
        data: {
          status: "SUCCESS",
          cfPaymentId,
          ...payoutData,
        },
      });
      await writeSystemMessage(reservation.id, `Extension paid. Session end time updated to ${extension.requestedEndTime}.`, tx);
      return "applied" as const;
      });
      if (applied === "already-claimed") return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isUniqueConstraintError(error) && !message.includes("session end time changed")) throw error;
      const latest = await prisma.extensionRequest.findUnique({ where: { id: extension.id }, select: { status: true } });
      if (latest?.status === "PAID") return;
      await this.markExtensionPaymentReview({
        extensionId: extension.id,
        reservationId: reservation.id,
        txnId: txn.id,
        cfPaymentId,
        reason: message.includes("session end time changed")
          ? "The session end time changed before the extension payment was applied"
          : "Extension slot became unavailable while applying the paid extension",
      });
      return;
    }

    await scheduleQstashJob(
      { job: "auto-complete", reservationId: reservation.id },
      autoCompleteDueAt({ endAt: endTimeForDate(reservation.startDate, extension.requestedEndTime), checkedIn: true, v2: isV2(reservation) }),
    );

    await sendPaymentDocument(txn.id).catch((error) => {
      console.error("[PostBookingService] Extension payment document failed:", error);
    });
  }

  static async applyAdditionalChargePayment(txnId: string, cfPaymentId?: string) {
    await withTransientRetry(() => this.applyAdditionalChargePaymentOnce(txnId, cfPaymentId));
  }

  private static async applyAdditionalChargePaymentOnce(txnId: string, cfPaymentId?: string) {
    const txn = await prisma.transaction.findUnique({
      where: { id: txnId },
      include: {
        additionalCharge: {
          include: {
            reservation: {
              include: {
                listing: { include: { user: { include: { paymentDetails: true } } } },
              },
            },
          },
        },
      },
    });
    const charge = txn?.additionalCharge;
    const reservation = charge?.reservation;
    if (!txn || !charge || !reservation) return;
    if (charge.status === "PAID") {
      await sendPaymentDocument(txn.id).catch((error) => {
        console.error("[PostBookingService] Charge payment document recovery failed:", error);
      });
      return;
    }
    if (charge.status !== "PENDING_PAYMENT") {
      await this.markChargePaymentReview({
        chargeId: charge.id,
        reservationId: reservation.id,
        txnId: txn.id,
        cfPaymentId,
        reason: `Payment arrived after charge status changed to ${charge.status}`,
      });
      return;
    }

    if (chargeLinkOpenedAt(charge).getTime() + ADDITIONAL_CHARGE_EXPIRY_MS <= Date.now()) {
      await this.markChargePaymentReview({
        chargeId: charge.id,
        reservationId: reservation.id,
        txnId: txn.id,
        cfPaymentId,
        reason: "Payment arrived after the additional charge link expired",
      });
      return;
    }

    if (reservation.status !== "CHECKED_IN" && reservation.status !== "COMPLETED") {
      await this.markChargePaymentReview({
        chargeId: charge.id,
        reservationId: reservation.id,
        txnId: txn.id,
        cfPaymentId,
        reason: "The booking is no longer eligible for an additional charge",
      });
      return;
    }

    const paidAt = new Date();
    const payoutData = await getOwnerPayoutData(reservation, txn, isV2(reservation) ? payoutDueAfterCompletion(paidAt) : addDays(paidAt, 5));
    const applied = await prisma.$transaction(async (tx) => {
      const chargeUpdate = await tx.additionalCharge.updateMany({
        where: { id: charge.id, status: "PENDING_PAYMENT" },
        data: { status: "PAID", cfPaymentId, paidAt: new Date() },
      });
      if (chargeUpdate.count !== 1) return false;
      await tx.transaction.update({
        where: { id: txn.id },
        data: {
          status: "SUCCESS",
          cfPaymentId,
          ...payoutData,
        },
      });
      await writeSystemMessage(reservation.id, `${charge.type === "DAMAGE" ? "Damage" : "Service"} charge paid: Rs. ${charge.totalAmount}.`, tx);
      return true;
    });
    if (!applied) return;

    await sendPaymentDocument(txn.id).catch((error) => {
      console.error("[PostBookingService] Charge payment document failed:", error);
    });
  }

  static async expireExtensionRequests(limit = 200, extensionId?: string) {
    const now = new Date();
    const extensions = await prisma.extensionRequest.findMany({
      where: {
        ...(extensionId ? { id: extensionId } : {}),
        status: "PENDING_PAYMENT",
        expiresAt: { lte: now },
      },
      take: limit,
    });

    for (const extension of extensions) {
      await prisma.$transaction(async (tx) => {
        const expired = await tx.extensionRequest.updateMany({
          where: {
            id: extension.id,
            status: "PENDING_PAYMENT",
          },
          data: { status: "EXPIRED", expiredAt: now },
        });
        if (expired.count !== 1) return;
        await tx.transaction.updateMany({
          where: { extensionRequestId: extension.id, status: "PENDING" },
          data: { status: "EXPIRED" },
        });
        await writeSystemMessage(extension.reservationId, "Pending extension request expired.", tx);
      });
    }

    return extensions.map((extension) => ({ id: extension.id, status: "expired" }));
  }

  static async expireAdditionalCharges(limit = 200, chargeId?: string) {
    const now = new Date();
    const expiredBefore = new Date(now.getTime() - ADDITIONAL_CHARGE_EXPIRY_MS);
    const charges = await prisma.additionalCharge.findMany({
      where: {
        ...(chargeId ? { id: chargeId } : {}),
        status: "PENDING_PAYMENT",
        OR: [
          { approvedAt: { lte: expiredBefore, not: null } },
          { approvedAt: { isSet: false }, createdAt: { lte: expiredBefore } },
          { approvedAt: null, createdAt: { lte: expiredBefore } },
        ],
      },
      select: { id: true, reservationId: true },
      take: limit,
    });

    const results: Array<{ id: string; status: "expired" | "skipped" }> = [];
    for (const charge of charges) {
      const expired = await prisma.$transaction(async (tx) => {
        const update = await tx.additionalCharge.updateMany({
          where: {
            id: charge.id,
            status: "PENDING_PAYMENT",
          },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            failureReason: "Payment link expired",
          },
        });
        if (update.count !== 1) return false;
        await tx.transaction.updateMany({
          where: { additionalChargeId: charge.id, status: "PENDING" },
          data: { status: "EXPIRED", description: "Additional charge payment link expired" },
        });
        await writeSystemMessage(charge.reservationId, "Pending additional charge payment link expired.", tx);
        return true;
      });
      results.push({ id: charge.id, status: expired ? "expired" : "skipped" });
    }

    return results;
  }

  static async getExtensionPayment(extensionId: string, token: string) {
    if (!OBJECT_ID_PATTERN.test(extensionId) || !PAYMENT_TOKEN_PATTERN.test(token)) return null;
    const extension = await prisma.extensionRequest.findFirst({
      where: { id: extensionId, paymentTokenHash: tokenHash(token) },
      include: {
        transactions: { orderBy: { createdAt: "desc" }, take: 1 },
        reservation: { include: { listing: true, billingDetail: true, user: { select: { name: true } } } },
      },
    });
    if (!extension) return null;
    if (extension.status === "PENDING_PAYMENT" && extension.expiresAt.getTime() <= Date.now()) return null;
    return extension;
  }

  /** Rule 46(e), V2 bookings only: an extension that takes an unregistered customer's booking to ₹50,000 or more needs their name and address before payment. */
  static async extensionNeedsRecipientAddress(extension: {
    status: string;
    extraAmount: number;
    reservation: { id: string; invoiceFlow: Reservation["invoiceFlow"]; billingSnapshot: Prisma.JsonValue | null; billingDetail: Parameters<typeof hasInvoiceRecipient>[0]["billingDetail"] };
  }) {
    if (!isV2(extension.reservation) || extension.status !== "PENDING_PAYMENT" || hasInvoiceRecipient(extension.reservation)) return false;
    const paid = await prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { reservationId: extension.reservation.id, status: "SUCCESS" },
    });
    return requiresRecipientAddress((paid._sum.amount ?? 0) + extension.extraAmount, false);
  }

  /** The extension's Cashfree session, withheld while Rule 46(e) still needs the customer's name and address. */
  static async extensionPaymentSession(extension: Parameters<typeof PostBookingService.extensionNeedsRecipientAddress>[0] & {
    transactions: Array<{ cfPaymentSessionId: string | null }>;
  }) {
    const needsRecipient = await this.extensionNeedsRecipientAddress(extension);
    return { needsRecipient, paymentSessionId: needsRecipient ? null : extension.transactions[0]?.cfPaymentSessionId ?? null };
  }

  /** Saves the invoice recipient and returns the payment session it unlocks. */
  static async saveExtensionRecipient(extensionId: string, token: string, recipient: { customerName: string; customerAddress: string }) {
    const extension = await this.getExtensionPayment(extensionId, token);
    if (!extension) throw new UserFacingError("This extension payment link is invalid or expired", 410);
    if (extension.status !== "PENDING_PAYMENT") throw new UserFacingError("Only pending extensions can be paid", 409);
    const billingSnapshot = withInvoiceRecipient(extension.reservation.billingSnapshot, recipient);
    await prisma.reservation.update({ where: { id: extension.reservationId }, data: { billingSnapshot } });
    const session = await this.extensionPaymentSession({ ...extension, reservation: { ...extension.reservation, billingSnapshot: billingSnapshot as Prisma.JsonObject } });
    if (!session.paymentSessionId) throw new UserFacingError("This extension can't be paid yet. Refresh the page and try again.", 409);
    return session.paymentSessionId;
  }

  static async createExtensionPaymentLinkForCustomer(extensionId: string, customerId: string) {
    const extension = await prisma.extensionRequest.findUnique({
      where: { id: extensionId },
      include: { reservation: true },
    });
    if (!extension) throw new UserFacingError("Extension request not found", 404);
    if (extension.reservation.userId !== customerId) throw new UserFacingError("Unauthorized", 403);
    if (extension.status !== "PENDING_PAYMENT") throw new UserFacingError("Only pending extensions can be paid", 409);
    if (extension.expiresAt.getTime() <= Date.now()) throw new UserFacingError("This extension payment link has expired", 410);

    const { token, hash } = createPaymentToken();
    await prisma.extensionRequest.update({
      where: { id: extensionId },
      data: { paymentTokenHash: hash },
    });
    return `${getValidatedBaseUrl()}/pay/ext/${extensionId}?token=${encodeURIComponent(token)}`;
  }

  private static async expireAdditionalChargeIfNeeded(charge: {
    id: string;
    reservationId: string;
    status: string;
    createdAt: Date;
    approvedAt: Date | null;
  }) {
    if (
      charge.status !== "PENDING_PAYMENT" ||
      chargeLinkOpenedAt(charge).getTime() + ADDITIONAL_CHARGE_EXPIRY_MS > Date.now()
    ) {
      return false;
    }

    return await prisma.$transaction(async (tx) => {
      const expired = await tx.additionalCharge.updateMany({
        where: { id: charge.id, status: "PENDING_PAYMENT" },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          failureReason: "Payment link expired",
        },
      });
      if (expired.count !== 1) return false;
      await tx.transaction.updateMany({
        where: { additionalChargeId: charge.id, status: "PENDING" },
        data: { status: "EXPIRED", description: "Additional charge payment link expired" },
      });
      await writeSystemMessage(charge.reservationId, "Pending additional charge payment link expired.", tx);
      return true;
    });
  }

  static async getChargePayment(chargeId: string, token: string) {
    if (!OBJECT_ID_PATTERN.test(chargeId) || !PAYMENT_TOKEN_PATTERN.test(token)) return null;
    const charge = await prisma.additionalCharge.findFirst({
      where: { id: chargeId, paymentTokenHash: tokenHash(token) },
      include: {
        transactions: { orderBy: { createdAt: "desc" }, take: 1 },
        reservation: { include: { listing: true } },
      },
    });
    if (!charge) return null;
    if (await this.expireAdditionalChargeIfNeeded(charge)) return null;
    return charge;
  }

  static async createChargePaymentLinkForCustomer(chargeId: string, customerId: string) {
    const charge = await prisma.additionalCharge.findUnique({
      where: { id: chargeId },
      include: { reservation: true },
    });
    if (!charge) throw new UserFacingError("Charge not found", 404);
    if (charge.reservation.userId !== customerId) throw new UserFacingError("Unauthorized", 403);
    if (await this.expireAdditionalChargeIfNeeded(charge)) {
      throw new UserFacingError("This charge payment link has expired", 410);
    }
    if (charge.status !== "PENDING_PAYMENT") throw new UserFacingError("Only pending charges can be paid", 409);

    const { token, hash } = createPaymentToken();
    await prisma.additionalCharge.update({
      where: { id: chargeId },
      data: { paymentTokenHash: hash },
    });
    return `${getValidatedBaseUrl()}/pay/charge/${chargeId}?token=${encodeURIComponent(token)}`;
  }
}
