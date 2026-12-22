import crypto from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { findGenerationFailures } from "@/lib/admin/generationFailures";
import { createOfflineBooking } from "@/lib/admin/offlineBooking";
import { cfCreateRefund, cfFetchRefund } from "@/lib/cashfree/cashfree";
import { createOrderSplit } from "@/lib/cashfree/easySplit";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { recordStudioRecovery } from "@/lib/payout/recovery";
import { PayoutService } from "@/lib/payout/service";
import { RefundService } from "@/lib/refund/service";
import { CancellationService } from "@/lib/reservation/cancellation";
import type { SafeUser } from "@/types/user";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { validGstin } from "../support/gstin";
import { trackCreated } from "../support/run-state";

const refundCalls = vi.mocked(cfCreateRefund);
const refundStatus = vi.mocked(cfFetchRefund);
const splitCalls = vi.mocked(createOrderSplit);
const STUDIO_GSTIN = validGstin("29", "ABCCA1234F");
const HOUR = 60 * 60 * 1000;
const reservationIds: string[] = [];
const ownerIds: string[] = [];

/** A Cashfree answer we can't read: the call timed out, so the refund may or may not exist. */
const timeout = () => Object.assign(new Error("Cashfree Refund API Error: timeout of 30000ms exceeded"), { rejected: false });
/** Cashfree refused the refund with a 4xx. */
const refusal = () => Object.assign(new Error("Cashfree Refund API Error: refund amount is invalid"), { rejected: true });

/** Fails the first split of one order only: `processDueSplits` pays every due payment in the shared test DB, so a bare one-shot rejection could land on another. */
function failFirstSplit(orderId: string, error: Error) {
  let failed = false;
  splitCalls.mockImplementation(async (input) => {
    if (input.orderId !== orderId || failed) return;
    failed = true;
    throw error;
  });
}

beforeEach(() => {
  refundCalls.mockClear();
  refundStatus.mockReset();
  refundStatus.mockResolvedValue("SUCCESS");
  splitCalls.mockReset();
  splitCalls.mockResolvedValue(undefined);
});

afterAll(async () => {
  const recoveries = await prisma.studioRecovery.findMany({ where: { ownerId: { in: ownerIds } }, select: { id: true } });
  await prisma.recoveryDeduction.deleteMany({ where: { recoveryId: { in: recoveries.map((recovery) => recovery.id) } } });
  await prisma.studioRecovery.deleteMany({ where: { ownerId: { in: ownerIds } } });
  await prisma.paymentRefund.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.reservationSlot.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.auditLog.deleteMany({ where: { resourceId: { in: reservationIds } } });
  await prisma.reservationChatMessage.deleteMany({ where: { reservationId: { in: reservationIds } } });
});

function istSlot(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60 * 1000).toISOString();
  return { date: ist.slice(0, 10), startDate: new Date(`${ist.slice(0, 10)}T00:00:00.000Z`), time: ist.slice(11, 16) };
}

async function studio(name: string) {
  const suffix = `${name}-${Date.now()}`;
  const user = async (role: "OWNER" | "CUSTOMER") => {
    const created = await prisma.user.create({
      data: { name: `QA refund ${role.toLowerCase()} ${suffix}`, email: qaEmail(role === "OWNER" ? "owner" : "customer", `refund-${role}-${suffix}`), phone: qaPhone(role === "OWNER" ? "owner" : "customer"), role },
    });
    trackCreated("user", created.id);
    return created;
  };
  const [owner, customer] = [await user("OWNER"), await user("CUSTOMER")];
  ownerIds.push(owner.id);
  const paymentDetails = await prisma.paymentDetails.create({
    data: {
      userId: owner.id,
      accountHolderName: "QA Owner",
      bankName: "QA Bank",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      cashfreeVendorId: `qa_vendor_${suffix}`,
      companyName: `QA Refund Studio Pvt Ltd ${suffix}`,
      gstin: STUDIO_GSTIN,
    },
  });
  trackCreated("paymentDetails", paymentDetails.id);
  const listing = await prisma.listing.create({
    data: {
      slug: `qa-refund-${suffix}`.toLowerCase(),
      title: `QA Refund Studio ${suffix}`,
      description: "<p>QA refund studio</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"],
      category: "Indoor Studio",
      locationValue: "Bengaluru",
      actualLocation: { display_name: "Bengaluru, Karnataka", state: "Karnataka" },
      propertyStateCode: "29",
      price: 1200,
      userId: owner.id,
      amenities: [],
      otherAmenities: [],
      addons: [],
      operationalDays: { start: "Mon", end: "Sun" },
      operationalHours: { start: "12:00 AM", end: "11:59 PM" },
      minimumBookingHours: 1,
      maximumPax: 10,
      instantBooking: true,
      type: ["Photography"],
      terms: true,
      status: "VERIFIED",
      active: false,
      hasSets: false,
      setsHaveSamePrice: false,
    },
  });
  trackCreated("listing", listing.id);
  return { suffix, owner, customer, listing, companyName: paymentDetails.companyName! };
}

/** A completed V2 booking at a GST studio paid online, its ₹2,477.76 payout due now. */
async function completedBooking(name: string) {
  const { suffix, owner, customer, listing, companyName } = await studio(name);
  const start = istSlot(new Date(Date.now() - 5 * HOUR));
  const end = istSlot(new Date(Date.now() - 3 * HOUR));
  const reservation = await prisma.reservation.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      bookingId: `BKG-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      startDate: start.startDate,
      startTime: start.time,
      endTime: end.time,
      totalPrice: 2832,
      status: "COMPLETED",
      completedAt: new Date(Date.now() - 3 * HOUR),
      invoiceFlow: "V2",
      sellerType: "STUDIO",
      sellerGstin: STUDIO_GSTIN,
      sellerLegalName: companyName,
      sellerStateCode: "29",
    },
  });
  trackCreated("reservation", reservation.id);
  reservationIds.push(reservation.id);
  const payoutDueAt = new Date(Date.now() - HOUR);
  const base = await prisma.transaction.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      reservationId: reservation.id,
      bookingId: reservation.bookingId,
      amount: 2832,
      status: "SUCCESS",
      purpose: "BASE_BOOKING",
      cfOrderId: `qa_refund_order_${suffix}`,
      cfTxnRef: `qa_refund_${suffix}`,
      gstOwnedBy: "STUDIO",
      baseAmountBeforeGst: 2400,
      payoutAmountToOwner: 2477.76,
      payoutDueAt,
      metadata: { note: "qa refund base" },
      createdAt: new Date(Date.now() - 6 * HOUR),
    },
  });
  trackCreated("transaction", base.id);
  await PaymentVoucherService.ensureReceiptVoucherForTransaction(base.id);
  return { owner, customer, reservation, base, payoutDueAt };
}

const goodwill = (reservationId: string, actorId: string, amount: number, idempotencyKey = crypto.randomUUID()) =>
  CancellationService.refund({ reservationId, amount, reason: "Air conditioning failed", actorId, idempotencyKey });

describe("refund claims (C1, M3, M4)", () => {
  it("a refused full refund leaves the payment and its payout exactly as they were", async () => {
    const { customer, reservation, base, payoutDueAt } = await completedBooking("refused");
    refundCalls.mockRejectedValueOnce(refusal());
    await expect(goodwill(reservation.id, customer.id, 2832)).rejects.toThrow(/refund amount is invalid/);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: null, payoutDueAt });
    expect(await prisma.paymentRefund.findFirstOrThrow({ where: { transactionId: base.id } })).toMatchObject({ status: "FAILED", amount: 2832 });
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBeNull();
  });

  it("a refund Cashfree holds isn't paid out or documented, lets other refunds through, and is undone when refused", async () => {
    const { customer, reservation, base } = await completedBooking("held");
    const idempotencyKey = crypto.randomUUID();
    refundCalls.mockResolvedValueOnce("PENDING");
    refundStatus.mockResolvedValue("PENDING");
    expect(await goodwill(reservation.id, customer.id, 500, idempotencyKey)).toMatchObject({ refund: 0, pending: 500, vouchers: 0 });
    expect(await goodwill(reservation.id, customer.id, 500, idempotencyKey)).toMatchObject({ refund: 0, pending: 500 });
    expect(refundCalls).toHaveBeenCalledTimes(1);
    expect(await prisma.paymentVoucher.count({ where: { transactionId: base.id, voucherType: "REFUND_VOUCHER" } })).toBe(0);
    await PayoutService.processDueSplits();
    expect(splitCalls.mock.calls.filter(([input]) => input.orderId === base.cfOrderId)).toHaveLength(0);

    expect(await goodwill(reservation.id, customer.id, 300)).toMatchObject({ refund: 300, pending: 0 });
    refundStatus.mockResolvedValue("FAILED");
    await RefundService.documentPendingRefunds();
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: 300 });
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBe(300);
  });

  it("a refund refused after it was accepted is listed for staff, who send it again once", async () => {
    const { customer, reservation, base } = await completedBooking("refused-later");
    refundCalls.mockResolvedValueOnce("PENDING");
    refundStatus.mockResolvedValue("PENDING");
    await goodwill(reservation.id, customer.id, 500);
    refundStatus.mockResolvedValue("FAILED");
    await RefundService.documentPendingRefunds();
    const listed = async () => (await findGenerationFailures(200)).filter((failure) => failure.bookingId === reservation.bookingId && failure.kind === "refundRefused");
    const [refused] = await listed();
    expect(refused).toMatchObject({ amount: 500 });
    refundCalls.mockRejectedValueOnce(refusal());
    await expect(CancellationService.resendRefusedRefund(refused.id, customer.id)).rejects.toThrow(/amount is invalid/);
    expect(await listed()).toMatchObject([{ id: refused.id }]);
    await CancellationService.resendRefusedRefund(refused.id, customer.id);
    expect(await listed()).toEqual([]);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 500 });
    await expect(CancellationService.resendRefusedRefund(refused.id, customer.id)).rejects.toThrow(/already sent again/);
  });

  it("a full refund refused after its booking ended gives the studio its payout back", async () => {
    const { customer, reservation, base } = await completedBooking("refused-after-end");
    await prisma.transaction.update({ where: { id: base.id }, data: { payoutDueAt: null, payoutAmountToOwner: null } });
    refundCalls.mockResolvedValueOnce("PENDING");
    refundStatus.mockResolvedValue("PENDING");
    await goodwill(reservation.id, customer.id, 2832);
    refundStatus.mockResolvedValue("FAILED");
    await RefundService.documentPendingRefunds();
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: null, payoutAmountToOwner: 2477.76, payoutDueAt: expect.any(Date) });
  });

  it("a completed booking's invoice waits for its refund without counting as failed, and is issued however long that takes", async () => {
    const { customer, reservation } = await completedBooking("late-refund");
    refundCalls.mockResolvedValueOnce("PENDING");
    refundStatus.mockResolvedValue("PENDING");
    await goodwill(reservation.id, customer.id, 500);
    const failed = async () => (await findGenerationFailures(200)).filter((failure) => failure.kind === "booking" && failure.id === reservation.id);
    expect(await failed()).toEqual([]);
    await prisma.reservation.update({ where: { id: reservation.id }, data: { completedAt: new Date(Date.now() - 20 * 24 * HOUR) } });
    expect(await InvoiceService.issueMissingBookingEndInvoices(5, reservation.id)).toEqual([]);
    refundStatus.mockResolvedValue("SUCCESS");
    await RefundService.documentPendingRefunds();
    await InvoiceService.issueMissingBookingEndInvoices(5, reservation.id);
    expect(await prisma.invoice.findMany({ where: { reservationId: reservation.id } })).toMatchObject([{ totalAmount: 2332 }]);
  });

  it("a refund Cashfree answers as refused is released and reported", async () => {
    const { customer, reservation, base } = await completedBooking("answered-refused");
    refundCalls.mockResolvedValueOnce("FAILED");
    await expect(goodwill(reservation.id, customer.id, 500)).rejects.toThrow(/refused this refund/);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: null });
  });

  it("a refund staff chose not to email never queues its document for delivery", async () => {
    const { customer, reservation, base } = await completedBooking("no-email");
    await CancellationService.refund({ reservationId: reservation.id, amount: 500, reason: "Air conditioning failed", actorId: customer.id, idempotencyKey: crypto.randomUUID(), email: false });
    expect(await prisma.paymentVoucher.findFirstOrThrow({ where: { transactionId: base.id, voucherType: "REFUND_VOUCHER" } })).toMatchObject({ status: "STORED", emailSentAt: null });
  });

  it("a timed-out refund keeps its claim, is reconciled with Cashfree and is never sent twice", async () => {
    const { customer, reservation, base } = await completedBooking("timeout");
    const idempotencyKey = crypto.randomUUID();
    refundCalls.mockRejectedValueOnce(timeout());
    refundStatus.mockResolvedValue("MISSING");
    await expect(goodwill(reservation.id, customer.id, 500, idempotencyKey)).rejects.toThrow(/isn't confirmed yet/);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: 500 });
    expect(await prisma.paymentRefund.findFirstOrThrow({ where: { transactionId: base.id } })).toMatchObject({ status: "PENDING", method: "CASHFREE" });

    await expect(goodwill(reservation.id, customer.id, 300)).rejects.toThrow(/isn't confirmed yet/);
    await expect(PayoutService.markPaidManually({ transactionId: base.id, adminId: customer.id })).rejects.toThrow(/refunded by someone else/);

    refundStatus.mockResolvedValue("SUCCESS");
    expect(await goodwill(reservation.id, customer.id, 500, idempotencyKey)).toMatchObject({ refund: 500 });
    expect(await goodwill(reservation.id, customer.id, 500, idempotencyKey)).toMatchObject({ refund: 500 });
    expect(refundCalls).toHaveBeenCalledTimes(1);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 500 });
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBe(500);
    expect(await prisma.paymentVoucher.count({ where: { transactionId: base.id, voucherType: "REFUND_VOUCHER" } })).toBe(1);
    expect(await prisma.paymentRefund.findFirstOrThrow({ where: { transactionId: base.id } })).toMatchObject({ status: "SUCCEEDED", documentedAt: expect.any(Date) });
  });

  it("a timed-out refund the sweep confirms recomputes the payout before it can be split", async () => {
    const { customer, reservation, base } = await completedBooking("sweep-payout");
    refundCalls.mockRejectedValueOnce(timeout());
    refundStatus.mockResolvedValue("MISSING");
    await expect(goodwill(reservation.id, customer.id, 1416)).rejects.toThrow(/isn't confirmed yet/);

    refundStatus.mockResolvedValue("SUCCESS");
    await RefundService.documentPendingRefunds();
    const refunded = await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } });
    expect(refunded).toMatchObject({ refundedAmount: 1416, payoutAmountToOwner: 1238.88, baseAmountBeforeGst: 1200 });
    expect(refunded.metadata).toMatchObject({ payoutBreakdown: { collected: 1416, commission: 144, payout: 1238.88 } });

    await PayoutService.processDueSplits();
    expect(splitCalls.mock.calls.filter(([input]) => input.orderId === base.cfOrderId).map(([input]) => input.split[0].amount)).toEqual([1238.88]);
  });

  it("a payout claimed over a stale amount is recomputed from what was refunded", async () => {
    const { customer, reservation, base } = await completedBooking("stale-payout");
    await goodwill(reservation.id, customer.id, 1416);
    await prisma.transaction.update({ where: { id: base.id }, data: { payoutAmountToOwner: 2477.76 } });
    await PayoutService.processDueSplits();
    expect(splitCalls.mock.calls.filter(([input]) => input.orderId === base.cfOrderId).map(([input]) => input.split[0].amount)).toEqual([1238.88]);
  });

  it("holds payouts for three days after the owner changes the bank account", async () => {
    const { reservation, base } = await completedBooking("bank-hold");
    const { userId } = await prisma.listing.findUniqueOrThrow({ where: { id: reservation.listingId } });
    const sent = async () => (await PayoutService.processDueSplits()).filter((result) => result.id === base.id);
    const changedDaysAgo = (days: number) => prisma.paymentDetails.update({ where: { userId }, data: { bankChangedAt: new Date(Date.now() - days * 24 * 60 * 60 * 1000) } });

    await changedDaysAgo(2);
    expect(await sent()).toEqual([]);
    await changedDaysAgo(4);
    expect(await sent()).toEqual([{ id: base.id, ok: true }]);
  });

  it("a payout a refresh recomputes to nothing is marked done with no split, and never fails or retries", async () => {
    const { reservation, base } = await completedBooking("zero-payout");
    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: "NO_SHOW", noShowAt: new Date() } });
    await prisma.transaction.update({ where: { id: base.id }, data: { refundedAmount: 2532 } });
    expect((await PayoutService.processDueSplits()).find((result) => result.id === base.id)).toEqual({ id: base.id, ok: true });
    expect(splitCalls.mock.calls.filter(([input]) => input.orderId === base.cfOrderId)).toHaveLength(0);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({
      payoutAmountToOwner: 0, payoutDueAt: null, payoutDoneAt: expect.any(Date), payoutSplitAt: null, payoutClaimedAt: null,
    });
    expect((await PayoutService.processDueSplits()).find((result) => result.id === base.id)).toBeUndefined();
  });

  it("resubmitting a goodwill refund that failed part way refunds only what is left", async () => {
    const { customer, reservation, base } = await completedBooking("resubmit");
    const charge = await prisma.transaction.create({
      data: {
        userId: customer.id, listingId: reservation.listingId, reservationId: reservation.id, bookingId: reservation.bookingId,
        amount: 708, status: "SUCCESS", purpose: "ADDITIONAL_CHARGE", cfOrderId: `qa_refund_order_extra_${reservation.id}`, gstOwnedBy: "STUDIO", metadata: { type: "SERVICE" },
      },
    });
    trackCreated("transaction", charge.id);
    const idempotencyKey = crypto.randomUUID();
    refundCalls.mockImplementationOnce(async () => "SUCCESS").mockRejectedValueOnce(refusal());
    await expect(goodwill(reservation.id, customer.id, 900, idempotencyKey)).rejects.toThrow(/refund amount is invalid/);

    expect(await goodwill(reservation.id, customer.id, 900, idempotencyKey)).toMatchObject({ refund: 900 });
    expect(refundCalls.mock.calls.map(([input]) => [input.refund_amount, input.refund_id.endsWith(base.id)])).toEqual([[708, false], [192, true], [192, true]]);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 192 });
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBe(900);
    expect(await goodwill(reservation.id, customer.id, 900, idempotencyKey)).toMatchObject({ refund: 900 });
    expect(refundCalls).toHaveBeenCalledTimes(3);
  });

  it("concurrent refunds add to the booking's refunded total instead of overwriting it", async () => {
    const { customer, reservation } = await completedBooking("concurrent");
    await Promise.allSettled([goodwill(reservation.id, customer.id, 100), goodwill(reservation.id, customer.id, 200)]);
    const refunds = await prisma.paymentRefund.findMany({ where: { reservationId: reservation.id, status: "SUCCEEDED" } });
    const refunded = refunds.reduce((sum, refund) => sum + refund.amount, 0);
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBe(refunded);
  });
});

describe("payout claims (M1, M2)", () => {
  it("a refund can't take a payment whose payout split is in flight", async () => {
    const { customer, reservation, base } = await completedBooking("inflight");
    let finishSplit!: () => void;
    let splitStarted!: () => void;
    const started = new Promise<void>((resolve) => { splitStarted = resolve; });
    splitCalls.mockImplementation(async (input) => {
      if (input.orderId !== base.cfOrderId) return;
      splitStarted();
      await new Promise<void>((resolve) => { finishSplit = resolve; });
    });

    const payout = PayoutService.processDueSplits();
    await started;
    await expect(goodwill(reservation.id, customer.id, 500)).rejects.toThrow(/already been paid/);
    expect(refundCalls).not.toHaveBeenCalled();
    finishSplit();
    expect((await payout).find((result) => result.id === base.id)).toMatchObject({ ok: true });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: null, payoutClaimNet: 2477.76, payoutClaimMethod: "SPLIT" });
  });

  it("a split that may have gone out keeps its claim and recovery, and the retry resends the same amount once", async () => {
    const { owner, reservation, base } = await completedBooking("crash");
    await recordStudioRecovery({ ownerId: owner.id, reservationId: reservation.id, amount: 500, reason: "Rebooking cost", createdById: owner.id });
    const commissionCredit = await prisma.invoice.create({
      data: {
        invoiceNumber: `QA-CN-${crypto.randomUUID().slice(0, 8)}`, userId: owner.id, amount: 84.75, gstAmount: 15.25, totalAmount: 100, invoiceUrl: "",
        documentType: "CREDIT_NOTE", issuerType: "ARKANET", recipientType: "OWNER", payoutCreditDue: 100, payoutCreditPaid: 0,
      },
    });
    trackCreated("invoice", commissionCredit.id);
    failFirstSplit(base.cfOrderId!, new Error("Cashfree Easy Split API Error: socket hang up"));

    expect((await PayoutService.processDueSplits()).find((result) => result.id === base.id)).toMatchObject({ ok: false });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ payoutClaimNet: 2077.76, payoutClaimMethod: "SPLIT", payoutSplitAt: null });
    await expect(PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id })).rejects.toThrow(/in progress/);

    expect((await PayoutService.processDueSplits()).find((result) => result.id === base.id)).toMatchObject({ ok: true });
    const ours = splitCalls.mock.calls.filter(([input]) => input.orderId === base.cfOrderId).map(([input]) => [input.split[0].amount, input.idempotencyKey]);
    expect(ours).toEqual([[2077.76, `split-${base.id}`], [2077.76, `split-${base.id}`]]);
    expect(await prisma.recoveryDeduction.findMany({ where: { transactionId: base.id } })).toHaveLength(1);
    expect(await prisma.studioRecovery.findUniqueOrThrow({ where: { reservationId: reservation.id } })).toMatchObject({ recoveredAmount: 500 });
    expect(await prisma.payoutCommissionCredit.count({ where: { transactionId: base.id } })).toBe(1);
    expect(await prisma.invoice.findUniqueOrThrow({ where: { id: commissionCredit.id } })).toMatchObject({ payoutCreditPaid: 100 });
    const paid = await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } });
    expect(paid.payoutSplitAt).toBeInstanceOf(Date);
    expect(paid.metadata).toMatchObject({ recoveryDeductions: [{ amount: 500 }], commissionCreditLine: { label: "Commission credit", amount: 100 } });
    await prisma.payoutCommissionCredit.deleteMany({ where: { transactionId: base.id } });
  });

  it("a resend Cashfree answers 'already split' completes the payout, and a refused resend keeps its claim", async () => {
    const { base } = await completedBooking("already-split");
    const { base: other } = await completedBooking("refused-resend");
    const ourResults = async () => (await PayoutService.processDueSplits()).filter((result) => result.id === base.id || result.id === other.id);
    splitCalls.mockImplementation(async (input) => {
      if (input.orderId === base.cfOrderId || input.orderId === other.cfOrderId) throw new Error("Cashfree Easy Split API Error: socket hang up");
    });
    expect(await ourResults()).toEqual([expect.objectContaining({ ok: false }), expect.objectContaining({ ok: false })]);

    splitCalls.mockImplementation(async (input) => {
      if (input.orderId === base.cfOrderId) throw Object.assign(new Error("Cashfree Easy Split API Error: Split already exists for this order"), { rejected: true, responseContext: { message: "Split already exists for this order" } });
      if (input.orderId === other.cfOrderId) throw Object.assign(new Error("Cashfree Easy Split API Error: vendor inactive"), { rejected: true, responseContext: { message: "vendor inactive" } });
    });
    await ourResults();
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).payoutSplitAt).toBeInstanceOf(Date);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({ payoutSplitAt: null, payoutClaimMethod: "SPLIT", payoutClaimNet: 2477.76 });
  });

  it("a refused split releases its claim and recovery", async () => {
    const { owner, reservation, base } = await completedBooking("refused-split");
    await recordStudioRecovery({ ownerId: owner.id, reservationId: reservation.id, amount: 500, reason: "Rebooking cost", createdById: owner.id });
    failFirstSplit(base.cfOrderId!, Object.assign(new Error("Cashfree Easy Split API Error: vendor inactive"), { rejected: true }));

    expect((await PayoutService.processDueSplits()).find((result) => result.id === base.id)).toMatchObject({ ok: false });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ payoutClaimedAt: null, payoutClaimNet: null, payoutClaimMethod: null, payoutSplitAt: null });
    expect(await prisma.recoveryDeduction.count({ where: { transactionId: base.id } })).toBe(0);
    expect(await prisma.studioRecovery.findUniqueOrThrow({ where: { reservationId: reservation.id } })).toMatchObject({ recoveredAmount: 0 });
  });
});

describe("offline V2 bookings (C2, G3)", () => {
  it("are paid out like online bookings and cancel through a manual refund with the same documents", async () => {
    const { owner, customer, listing } = await studio("offline");
    const start = istSlot(new Date(Date.now() + 10 * 24 * HOUR));
    const admin = { id: owner.id, email: "qa-admin@contcave.test", name: "QA admin" } as unknown as SafeUser;
    const created = await createOfflineBooking({
      listingId: listing.id,
      customerEmail: customer.email,
      customerName: "QA offline customer",
      customerStateCode: "29",
      bookingDate: start.date,
      startTime: "10:00",
      endTime: "12:00",
      bookingType: "HOURLY",
      setIds: [],
      hoursBooked: 2,
      price: 2400,
      paymentMadeVia: "Bank transfer",
      paymentTerms: "Paid in full",
      commissionPercent: 30,
      nonGstModel: "principal",
      studioHasNoPan: true,
    }, admin);
    reservationIds.push(created.reservationId);
    trackCreated("reservation", created.reservationId);
    expect(created.payoutBreakdown).toMatchObject({ model: "A_AGENT", commission: 288, commissionGst: 51.84, tcs: 12, tds: 2.4, payout: 2477.76 });

    const payment = await prisma.transaction.findFirstOrThrow({ where: { reservationId: created.reservationId } });
    trackCreated("transaction", payment.id);
    expect(payment).toMatchObject({ cfOrderId: null, payoutSplitAt: null, payoutDoneAt: null, payoutAmountToOwner: 2477.76, gstOwnedBy: "STUDIO" });
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: created.reservationId } })).toMatchObject({ invoiceFlow: "V2", sellerType: "STUDIO", sellerGstin: STUDIO_GSTIN });

    const customerQuote = await CancellationService.quote(created.reservationId, "CUSTOMER", { id: payment.userId, staff: false });
    expect(customerQuote.blockedReason).toMatch(/paid offline/);
    const staffQuote = await CancellationService.quote(created.reservationId, "CUSTOMER", { id: owner.id, staff: true });
    expect(staffQuote).toMatchObject({ manualRefund: true, refund: 2832, blockedReason: null });

    await expect(CancellationService.cancel({ reservationId: created.reservationId, kind: "CUSTOMER", actor: { id: owner.id, staff: true } })).rejects.toThrow(/paid offline/);
    await CancellationService.cancel({
      reservationId: created.reservationId,
      kind: "CUSTOMER",
      actor: { id: owner.id, staff: true },
      manualRefund: { mode: "Bank transfer", reference: "UTR998877" },
    });

    expect(refundCalls).not.toHaveBeenCalled();
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: created.reservationId } })).toMatchObject({ status: "REFUNDED", refundAmount: 2832 });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({ status: "REFUNDED", refundedAmount: 2832, payoutDueAt: null });
    expect(await prisma.paymentRefund.findFirstOrThrow({ where: { transactionId: payment.id } })).toMatchObject({
      method: "MANUAL", status: "SUCCEEDED", manualMode: "Bank transfer", manualReference: "UTR998877", recordedById: owner.id, documentedAt: expect.any(Date),
    });
    const vouchers = await prisma.paymentVoucher.findMany({ where: { transactionId: payment.id }, orderBy: { createdAt: "asc" } });
    expect(vouchers.map((voucher) => [voucher.voucherType, voucher.amount, voucher.sellerGstin])).toEqual([
      ["RECEIPT_VOUCHER", 2832, STUDIO_GSTIN],
      ["REFUND_VOUCHER", 2832, STUDIO_GSTIN],
    ]);
    expect(vouchers[1].linkedVoucherId).toBe(vouchers[0].id);
  });
});
