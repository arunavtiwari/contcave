import crypto from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { cfCreateRefund, cfFetchRefund } from "@/lib/cashfree/cashfree";
import { InvoiceService } from "@/lib/invoice/service";
import { ListingService } from "@/lib/listing/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { deductRecoveries, releaseRecoveries } from "@/lib/payout/recovery";
import { PostBookingService } from "@/lib/post-booking/service";
import { refundUnappliedPayments } from "@/lib/post-booking/unappliedPayment";
import { CancellationService } from "@/lib/reservation/cancellation";
import { openCancellation } from "@/lib/reservation/cancellationTask";
import { ReservationService } from "@/lib/reservation/service";
import { TransactionService } from "@/lib/transaction/service";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { validGstin } from "../support/gstin";
import { asLegacyBooking } from "../support/legacy";
import { trackCreated } from "../support/run-state";

const refundCalls = vi.mocked(cfCreateRefund);
const refundStatus = vi.mocked(cfFetchRefund);
const STUDIO_GSTIN = validGstin("29", "ABCCA1234F");
const HOUR = 60 * 60 * 1000;
const reservationIds: string[] = [];
const ownerIds: string[] = [];

beforeEach(() => {
  refundCalls.mockClear();
  refundStatus.mockResolvedValue("SUCCESS");
});

afterAll(async () => {
  const recoveries = await prisma.studioRecovery.findMany({ where: { reservationId: { in: reservationIds } }, select: { id: true } });
  await prisma.recoveryDeduction.deleteMany({ where: { recoveryId: { in: recoveries.map((recovery) => recovery.id) } } });
  await prisma.paymentRefund.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.studioRecovery.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.auditLog.deleteMany({ where: { resource: "Reservation", resourceId: { in: reservationIds } } });
  await prisma.reservationChatMessage.deleteMany({ where: { reservationId: { in: reservationIds } } });
});

/** IST date key and 24-hour time label of an instant, as bookings store them. */
function istSlot(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60 * 1000).toISOString();
  return { startDate: new Date(`${ist.slice(0, 10)}T00:00:00.000Z`), time: ist.slice(11, 16) };
}

type Fixture = { sellerType?: "STUDIO" | "ARKANET"; startsInHours: number; status?: "CONFIRMED" | "COMPLETED" | "PENDING_APPROVAL"; businessGstin?: string; bookedHoursAgo?: number; cancellationFeePercent?: number };

async function booking(name: string, fixture: Fixture) {
  const suffix = `${name}-${Date.now()}`;
  const sellerType = fixture.sellerType ?? "STUDIO";
  const user = async (role: "OWNER" | "CUSTOMER") => {
    const created = await prisma.user.create({
      data: { name: `QA cancel ${role.toLowerCase()} ${suffix}`, email: qaEmail(role === "OWNER" ? "owner" : "customer", `cancel-${role}-${suffix}`), phone: qaPhone(role === "OWNER" ? "owner" : "customer"), role },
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
      ...(sellerType === "STUDIO" ? { companyName: `QA Cancel Studio Pvt Ltd ${suffix}`, gstin: STUDIO_GSTIN } : { pan: "ABCCA1234F" }),
    },
  });
  trackCreated("paymentDetails", paymentDetails.id);
  const listing = await prisma.listing.create({
    data: {
      slug: `qa-cancel-${suffix}`.toLowerCase(),
      title: `QA Cancel Studio ${suffix}`,
      description: "<p>QA cancellation studio</p>",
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

  const start = istSlot(new Date(Date.now() + fixture.startsInHours * HOUR));
  const end = istSlot(new Date(Date.now() + (fixture.startsInHours + 2) * HOUR));
  const reservation = await prisma.reservation.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      bookingId: `BKG-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      startDate: start.startDate,
      startTime: start.time,
      endTime: end.time,
      totalPrice: 2832,
      status: fixture.status ?? "CONFIRMED",
      createdAt: new Date(Date.now() - (fixture.bookedHoursAgo ?? 0) * HOUR),
      ...(fixture.status === "COMPLETED" ? { completedAt: new Date() } : {}),
      billingSnapshot: fixture.businessGstin ? { companyName: "QA Buyer Pvt Ltd", gstin: fixture.businessGstin, billingAddress: "12 MG Road, Bengaluru, Karnataka" } : undefined,
      invoiceFlow: "V2",
      cancellationFeePercent: fixture.cancellationFeePercent,
      sellerType,
      ...(sellerType === "STUDIO"
        ? { sellerGstin: STUDIO_GSTIN, sellerLegalName: paymentDetails.companyName, sellerStateCode: "29" }
        : { sellerGstin: ARKANET_VENTURES_GST.gstin, sellerLegalName: ARKANET_VENTURES_GST.companyName, sellerStateCode: ARKANET_VENTURES_GST.stateCode }),
    },
  });
  trackCreated("reservation", reservation.id);
  reservationIds.push(reservation.id);

  const base = await prisma.transaction.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      reservationId: reservation.id,
      bookingId: reservation.bookingId,
      amount: 2832,
      status: "SUCCESS",
      purpose: "BASE_BOOKING",
      cfOrderId: `qa_cancel_order_${suffix}`,
      cfTxnRef: `qa_cancel_${suffix}`,
      gstOwnedBy: sellerType,
      baseAmountBeforeGst: 2400,
      metadata: { note: "qa cancellation base" },
      createdAt: new Date(Date.now() - 2 * HOUR),
    },
  });
  trackCreated("transaction", base.id);
  const receipt = (await PaymentVoucherService.ensureReceiptVoucherForTransaction(base.id)).voucher;
  return { owner, customer, reservation, base, receipt };
}

const documents = async (reservationId: string) => ({
  reservation: await prisma.reservation.findUniqueOrThrow({ where: { id: reservationId } }),
  refunds: await prisma.paymentVoucher.findMany({ where: { reservationId, voucherType: "REFUND_VOUCHER" }, orderBy: { createdAt: "asc" } }),
  invoices: await prisma.invoice.findMany({ where: { reservationId }, orderBy: { createdAt: "asc" } }),
  slots: await prisma.reservationSlot.count({ where: { reservationId } }),
});

/** A booking for noon to 2 PM IST tomorrow whose studio marks a no-show an hour in, whatever time the test runs. */
async function noShowBooking(name: string) {
  const noon = new Date(`${istSlot(new Date(Date.now() + 24 * HOUR)).startDate.toISOString().slice(0, 10)}T12:00:00+05:30`);
  const created = await booking(name, { startsInHours: (noon.getTime() - Date.now()) / HOUR });
  vi.useFakeTimers({ now: noon.getTime() + HOUR, toFake: ["Date"] });
  try {
    await ReservationService.markNoShow(created.reservation.id, created.owner.id);
  } finally {
    vi.useRealTimers();
  }
  return created;
}

describe("cancelling confirmed V2 bookings", () => {
  it("customer cancels 72+ hours before: full refund on one refund voucher, no invoice, studio paid nothing", async () => {
    const { customer, reservation, base, receipt } = await booking("full", { startsInHours: 100 });
    const quote = await CancellationService.quote(reservation.id, "CUSTOMER", { id: customer.id, staff: false });
    expect(quote).toMatchObject({ paid: 2832, refund: 2832, refundPercent: 100, bookingValue: 2400, blockedReason: null });

    expect(await TransactionService.isForCancelledBooking(base)).toBe(false);
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    expect(await TransactionService.isForCancelledBooking(base)).toBe(true);
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "REFUNDED", refundAmount: 2832, refundNote: "Cancelled by the customer" });
    expect(after.reservation.cancelledAt).toBeInstanceOf(Date);
    expect(after.reservation.refundRecordedAt).toBeInstanceOf(Date);
    expect(after.invoices).toHaveLength(0);
    expect(after.refunds).toHaveLength(1);
    expect(after.refunds[0]).toMatchObject({ amount: 2832, linkedVoucherId: receipt.id, gstAmount: 432, sellerGstin: STUDIO_GSTIN, status: "EMAIL_SENT" });
    expect(refundCalls).toHaveBeenCalledWith(expect.objectContaining({ refund_amount: 2832, refund_id: expect.stringMatching(new RegExp(`^rf_cx[0-9a-f]{10}_${base.id}$`)) }));
    expect(after.reservation.cancellationRefundDue).toBeNull();
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED", refundedAmount: 2832, payoutDueAt: null });
  });

  it.each(["STUDIO", "ARKANET"] as const)("customer cancels for a full refund on a booking with the cancellation fee (%s seller): the fee is invoiced and is all ContCave's", async (sellerType) => {
    const { owner, customer, reservation, base } = await booking(`fee-${sellerType.toLowerCase()}`, { sellerType, startsInHours: 100, cancellationFeePercent: 2.3 });
    const actor = { id: customer.id, staff: false };
    expect(await CancellationService.quote(reservation.id, "CUSTOMER", actor)).toMatchObject({ paid: 2832, refund: 2766.86, refundPercent: 100, cancellationFee: 65.14 });
    expect(await CancellationService.quote(reservation.id, "STUDIO", { id: owner.id, staff: false })).toMatchObject({ refund: 2832, cancellationFee: 0 });

    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor });
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "PARTIALLY_REFUNDED", refundAmount: 2766.86, cancellationRefundDue: null, cancellationOpenedAt: null });
    expect(after.refunds).toHaveLength(1);
    expect(after.refunds[0].amount).toBe(2766.86);
    expect(after.invoices).toHaveLength(1);
    expect(after.invoices[0]).toMatchObject({
      documentType: sellerType === "STUDIO" ? "CUSTOMER_STUDIO_TAX_INVOICE" : "CUSTOMER_ARKANET_TAX_INVOICE",
      totalAmount: 65.14,
      amount: 55.2,
      gstAmount: 9.94,
    });
    expect(after.slots).toBe(0);
    const payment = await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } });
    expect(payment).toMatchObject({ status: "SUCCESS", refundedAmount: 2766.86, payoutAmountToOwner: 0, payoutDueAt: null });

    const { startDate } = after.reservation;
    const period = { periodStart: new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1)), periodEnd: new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0, 18, 29, 59, 999)) };
    await InvoiceService.processMonthlyOwnerInvoices({ ...period, sendEmails: false, ownerIds: [owner.id] });
    expect(await prisma.invoice.count({ where: { userId: owner.id, documentType: { in: ["OWNER_MONTHLY_BILL_OF_SUPPLY", "OWNER_MONTHLY_SELF_INVOICE"] } } })).toBe(0);
  });

  it("customer cancels within 24 hours of booking, 48+ hours before: full refund, studio paid nothing", async () => {
    const { customer, reservation, base } = await booking("free-window", { startsInHours: 60, bookedHoursAgo: 23 });
    const actor = { id: customer.id, staff: false };
    expect(await CancellationService.quote(reservation.id, "CUSTOMER", actor)).toMatchObject({ refund: 2832, refundPercent: 100, freeWindow: true });
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor });
    const after = await documents(reservation.id);
    expect(after.reservation.status).toBe("REFUNDED");
    expect(after.invoices).toHaveLength(0);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED", payoutDueAt: null });
  });

  it("the free window runs from the host's approval, and ends 24 hours after it", async () => {
    const { customer, reservation } = await booking("free-window-approved", { startsInHours: 60, bookedHoursAgo: 30 });
    const actor = { id: customer.id, staff: false };
    expect(await CancellationService.quote(reservation.id, "CUSTOMER", actor)).toMatchObject({ refundPercent: 50, freeWindow: false });
    await prisma.reservation.update({ where: { id: reservation.id }, data: { approvedAt: new Date(Date.now() - 10 * HOUR) } });
    expect(await CancellationService.quote(reservation.id, "CUSTOMER", actor)).toMatchObject({ refundPercent: 100, freeWindow: true });
  });

  it("customer cancels 24–72 hours before at a GST studio: 50% refund voucher, cancellation invoice for the rest, payout 842.40", async () => {
    const { customer, reservation, base, receipt } = await booking("half-gst", { startsInHours: 48 });
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "PARTIALLY_REFUNDED", refundAmount: 1416 });
    expect(after.refunds).toHaveLength(1);
    expect(after.refunds[0]).toMatchObject({ amount: 1416, taxableValue: 1200, cgstAmount: 108, sgstAmount: 108, linkedVoucherId: receipt.id });
    expect(after.invoices).toHaveLength(1);
    expect(after.invoices[0]).toMatchObject({
      documentType: "CUSTOMER_STUDIO_TAX_INVOICE",
      totalAmount: 1416,
      taxableValue: 1200,
      cgstAmount: 108,
      sgstAmount: 108,
      placeOfSupplyStateCode: "29",
      transactionIds: [base.id],
    });
    expect((after.invoices[0].lineItems as Array<{ description: string }>)[0].description).toBe("Cancellation charge: studio booking");

    const txn = await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } });
    expect(txn).toMatchObject({ status: "SUCCESS", refundedAmount: 1416, payoutAmountToOwner: 842.4 });
    expect(txn.payoutDueAt).toBeInstanceOf(Date);
    expect(txn.metadata).toMatchObject({ payoutBreakdown: { commission: 480, commissionGst: 86.4, tcs: 6, tds: 1.2 } });
  });

  it("customer cancels 24–72 hours before at a non-GST studio: ContCave invoices the ₹1,416 kept and pays the studio 719.28", async () => {
    const { customer, reservation, base } = await booking("half-nongst", { sellerType: "ARKANET", startsInHours: 30 });
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    const after = await documents(reservation.id);
    expect(after.refunds.map((voucher) => voucher.amount)).toEqual([1416]);
    expect(after.invoices).toHaveLength(1);
    expect(after.invoices[0]).toMatchObject({ documentType: "CUSTOMER_ARKANET_TAX_INVOICE", totalAmount: 1416, igstAmount: 216 });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ payoutAmountToOwner: 719.28, gstOwnedBy: "ARKANET" });
  });

  it("customer cancels under 24 hours: no refund, tax invoice for the full amount, payouts 2,251.20 and 1,918.08", async () => {
    for (const [sellerType, payout] of [["STUDIO", 2251.2], ["ARKANET", 1918.08]] as const) {
      const { customer, reservation, base } = await booking(`late-${sellerType}`, { sellerType, startsInHours: 10 });
      expect((await CancellationService.quote(reservation.id, "CUSTOMER", { id: customer.id, staff: false })).refund).toBe(0);
      await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
      const after = await documents(reservation.id);
      expect(after.reservation.status).toBe("CANCELLED");
      expect(after.refunds).toHaveLength(0);
      expect(after.invoices.map((invoice) => invoice.totalAmount)).toEqual([2832]);
      expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", payoutAmountToOwner: payout });
    }
    expect(refundCalls).not.toHaveBeenCalled();
  });

  it("no-show keeps everything on the invoice and pays the GST studio 2,251.20 (20% commission)", async () => {
    const { reservation, base } = await noShowBooking("noshow");
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ payoutAmountToOwner: 2251.2 });
    expect((await documents(reservation.id)).invoices.map((invoice) => invoice.totalAmount)).toEqual([2832]);
  });

  it("studio cancels: full refund voucher, no invoice, the studio isn't paid", async () => {
    const { owner, customer, reservation, base } = await booking("studio", { startsInHours: 5 });
    await expect(CancellationService.cancel({ reservationId: reservation.id, kind: "STUDIO", actor: { id: customer.id, staff: false } })).rejects.toThrow(/can't cancel/);
    await CancellationService.cancel({ reservationId: reservation.id, kind: "STUDIO", actor: { id: owner.id, staff: false } });
    const after = await documents(reservation.id);
    expect(after.reservation.status).toBe("REFUNDED");
    expect(after.refunds.map((voucher) => voucher.amount)).toEqual([2832]);
    expect(after.invoices).toHaveLength(0);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED", payoutDueAt: null });

    const blocks = await prisma.listingBlock.findMany({ where: { listingId: reservation.listingId } });
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ cancelledReservationId: reservation.id, startTime: reservation.startTime, endTime: reservation.endTime });
    await expect(ListingService.deleteBlock(owner.id, reservation.listingId, blocks[0].id)).rejects.toThrow(/stays blocked/);
  });

  it("misrepresentation after the invoice: credit note against it (pending reversal for a business), recovery deducted from the next payout", async () => {
    const { owner, reservation, base } = await booking("misrep", { status: "COMPLETED", startsInHours: -5, businessGstin: validGstin("27", "AAACB1234C") });
    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const [invoice] = (await documents(reservation.id)).invoices;
    expect(invoice).toMatchObject({ documentType: "CUSTOMER_STUDIO_TAX_INVOICE", totalAmount: 2832 });

    await expect(CancellationService.cancel({ reservationId: reservation.id, kind: "MISREPRESENTATION", actor: { id: owner.id, staff: true }, recovery: { amount: 2400.01, reason: "Rebooked elsewhere" } }))
      .rejects.toThrow(/booking value/);
    await CancellationService.cancel({ reservationId: reservation.id, kind: "MISREPRESENTATION", actor: { id: owner.id, staff: true }, recovery: { amount: 1000, reason: "Rebooked at a nearby studio" } });

    const after = await documents(reservation.id);
    expect(after.reservation.status).toBe("REFUNDED");
    expect(after.refunds).toHaveLength(0);
    const creditNote = after.invoices.find((document) => document.documentType === "CREDIT_NOTE");
    expect(creditNote).toMatchObject({
      linkedInvoiceId: invoice.id,
      transactionId: base.id,
      totalAmount: 2832,
      taxableValue: 2400,
      cgstAmount: 216,
      sgstAmount: 216,
      sellerGstin: STUDIO_GSTIN,
      placeOfSupplyStateCode: "29",
      pendingRecipientReversal: true,
      financialCreditNote: false,
      status: "EMAIL_SENT",
    });
    expect(creditNote?.invoiceNumber).toMatch(/^CN[0-9A-Z]{4}-\d{4}-\d{3,}$/);
    expect(await prisma.studioRecovery.findUnique({ where: { reservationId: reservation.id } })).toMatchObject({ amount: 1000, recoveredAmount: 0 });

    const otherPayment = crypto.randomBytes(12).toString("hex");
    const first = await prisma.$transaction((tx) => deductRecoveries(tx, { ownerId: owner.id, transactionId: base.id, payout: 600 }));
    expect(first).toMatchObject({ total: 600, net: 0 });
    expect(await prisma.$transaction((tx) => deductRecoveries(tx, { ownerId: owner.id, transactionId: base.id, payout: 600 }))).toMatchObject({ total: 600 });
    const second = await prisma.$transaction((tx) => deductRecoveries(tx, { ownerId: owner.id, transactionId: otherPayment, payout: 2000 }));
    expect(second).toMatchObject({ total: 400, net: 1600 });
    await prisma.$transaction((tx) => releaseRecoveries(tx, otherPayment));
    expect(await prisma.studioRecovery.findUnique({ where: { reservationId: reservation.id } })).toMatchObject({ recoveredAmount: 600 });
  });

  it("refuses to cancel once the studio's payout was sent", async () => {
    const { customer, reservation, base } = await booking("paid-out", { startsInHours: 100 });
    await prisma.transaction.update({ where: { id: base.id }, data: { payoutSplitAt: new Date() } });
    expect((await CancellationService.quote(reservation.id, "CUSTOMER", { id: customer.id, staff: false })).blockedReason).toMatch(/already been paid/);
    await expect(CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } })).rejects.toThrow(/already been paid/);
    expect((await documents(reservation.id)).reservation.status).toBe("CONFIRMED");
  });

  it("a refund Cashfree refuses after another payment was refunded keeps the cancellation, and the sweep refunds the rest under the same key", async () => {
    const { customer, reservation, base } = await booking("partly-refunded", { startsInHours: 100 });
    const extension = await prisma.transaction.create({
      data: {
        userId: customer.id, listingId: reservation.listingId, reservationId: reservation.id, bookingId: reservation.bookingId,
        amount: 708, status: "SUCCESS", purpose: "EXTENSION", cfOrderId: `qa_cancel_order_ext_${reservation.id}`, gstOwnedBy: "STUDIO", metadata: {},
      },
    });
    trackCreated("transaction", extension.id);
    refundCalls.mockImplementation(async (input) => {
      if (input.refund_id.endsWith(base.id)) throw Object.assign(new Error("Cashfree Refund API Error: insufficient balance"), { rejected: true });
      return "SUCCESS";
    });
    try {
      expect(await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } })).toMatchObject({ status: "REFUNDED", refund: 708 });
    } finally {
      refundCalls.mockImplementation(async () => "SUCCESS");
    }
    const [extensionRefundId, baseRefundId] = refundCalls.mock.calls.map(([input]) => input.refund_id);
    expect(extensionRefundId).toMatch(new RegExp(`^rf_cx[0-9a-f]{10}_${extension.id}$`));
    expect(baseRefundId.slice(0, 15)).toBe(extensionRefundId.slice(0, 15));
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).toMatchObject({ status: "REFUNDED", cancellationRefundDue: 3540, refundAmount: 708 });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: null });

    expect(await CancellationService.finishCancellations()).not.toContainEqual(expect.objectContaining({ id: reservation.id }));
    const later = new Date(Date.now() + 6 * 60 * 1000);
    expect(await CancellationService.finishCancellations(50, later)).toContainEqual({ id: reservation.id, status: "finished" });
    expect(refundCalls.mock.calls.at(-1)?.[0]).toMatchObject({ refund_amount: 2832, refund_id: `${baseRefundId.slice(0, 13)}r1_${base.id}` });
    expect(await prisma.paymentRefund.findMany({ where: { transactionId: base.id }, orderBy: { createdAt: "asc" } })).toMatchObject([
      { refundId: baseRefundId, status: "FAILED" },
      { refundId: `${baseRefundId.slice(0, 13)}r1_${base.id}`, status: "SUCCEEDED", attempt: 1 },
    ]);
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).toMatchObject({ cancellationRefundDue: null, refundAmount: 3540 });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED", refundedAmount: 2832 });
    expect(await CancellationService.finishCancellations(50, later)).not.toContainEqual(expect.objectContaining({ id: reservation.id }));
  });

  it("a refund Cashfree is still processing keeps its documents back, and the sweep issues them once it is confirmed", async () => {
    const { customer, reservation, base } = await booking("pending-refund", { startsInHours: 48 });
    refundCalls.mockResolvedValueOnce("PENDING");
    refundStatus.mockResolvedValue("PENDING");
    expect(await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } })).toMatchObject({ status: "PARTIALLY_REFUNDED", refund: 1416 });
    const waiting = await documents(reservation.id);
    expect(waiting.reservation).toMatchObject({ status: "PARTIALLY_REFUNDED", cancellationRefundDue: 1416, refundAmount: null });
    expect(waiting.reservation.cancellationOpenedAt).toBeInstanceOf(Date);
    expect([waiting.refunds.length, waiting.invoices.length, waiting.slots]).toEqual([0, 0, 0]);
    await InvoiceService.issueBookingEndInvoices(reservation.id);
    expect((await documents(reservation.id)).invoices).toHaveLength(0);

    const later = new Date(Date.now() + 6 * 60 * 1000);
    expect(await CancellationService.finishCancellations(50, later)).toContainEqual({ id: reservation.id, status: "skipped" });
    refundStatus.mockResolvedValue("SUCCESS");
    expect(await CancellationService.finishCancellations(50, later)).toContainEqual({ id: reservation.id, status: "finished" });
    const done = await documents(reservation.id);
    expect(done.reservation).toMatchObject({ cancellationRefundDue: null, cancellationOpenedAt: null, refundAmount: 1416 });
    expect(done.refunds).toMatchObject([{ amount: 1416 }]);
    expect(done.invoices).toMatchObject([{ totalAmount: 1416 }]);
    expect(refundCalls).toHaveBeenCalledTimes(1);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 1416, payoutAmountToOwner: 842.4 });
  });

  it("the sweep finishes a cancellation interrupted right after it was claimed, and tells the customer once", async () => {
    const { customer, reservation, base } = await booking("interrupted", { startsInHours: 10 });
    const cancelledAt = new Date(Date.now() - 10 * 60 * 1000);
    await prisma.reservationSlot.create({ data: { listingId: reservation.listingId, reservationId: reservation.id, dateKey: reservation.startDate.toISOString().slice(0, 10), slotKey: "10:00", setId: "" } });
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: {
        status: "CANCELLED",
        cancelledAt,
        ...openCancellation({ type: "BOOKING", kind: "CUSTOMER", actorId: customer.id, staff: false, paid: 2832, refund: 0, cancellationFee: 0, bookingValue: 2400, recovery: null, manualRefund: null }, cancelledAt),
      },
    });
    expect(await CancellationService.finishCancellations()).toContainEqual({ id: reservation.id, status: "finished" });
    const done = await documents(reservation.id);
    expect(done.slots).toBe(0);
    expect(done.invoices).toMatchObject([{ totalAmount: 2832 }]);
    expect(done.reservation).toMatchObject({ cancellationOpenedAt: null, cancellationNotifiedAt: expect.any(Date) });
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).payoutDueAt).toBeInstanceOf(Date);
    expect(refundCalls).not.toHaveBeenCalled();
    await prisma.reservation.update({ where: { id: reservation.id }, data: { cancellationOpenedAt: cancelledAt } });
    await CancellationService.finishCancellations();
    expect(await prisma.reservationChatMessage.count({ where: { reservationId: reservation.id, kind: "SYSTEM" } })).toBe(1);
    expect((await documents(reservation.id)).invoices).toHaveLength(1);
  });

  it("a cancellation whose notices were interrupted is told later, once the claim has expired", async () => {
    const { customer, reservation } = await booking("interrupted-notice", { startsInHours: 10 });
    const claimedAt = new Date(Date.now() - 6 * 60 * 1000);
    const interrupted = { type: "BOOKING", kind: "CUSTOMER", actorId: customer.id, staff: false, paid: 2832, refund: 0, cancellationFee: 0, bookingValue: 2400, recovery: null, manualRefund: null } as const;
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: "CANCELLED", cancelledAt: claimedAt, ...openCancellation(interrupted, claimedAt), cancellationNoticeClaimedAt: claimedAt },
    });
    const messages = () => prisma.reservationChatMessage.count({ where: { reservationId: reservation.id, kind: "SYSTEM" } });
    await CancellationService.finishCancellations();
    expect(await messages()).toBe(0);
    expect((await documents(reservation.id)).reservation.cancellationOpenedAt).toBeInstanceOf(Date);
    await prisma.reservation.update({ where: { id: reservation.id }, data: { cancellationNoticeClaimedAt: new Date(Date.now() - 11 * 60 * 1000) } });
    await CancellationService.finishCancellations();
    expect(await messages()).toBe(1);
    expect((await documents(reservation.id)).reservation.cancellationOpenedAt).toBeNull();
  });

  it("the sweep refunds a declined request that was interrupted before its refund was sent", async () => {
    const { reservation, base } = await booking("interrupted-decline", { status: "PENDING_APPROVAL", startsInHours: 100 });
    const openedAt = new Date(Date.now() - 10 * 60 * 1000);
    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: "CANCELLED", ...openCancellation({ type: "REQUEST", outcome: "DECLINED", rejectReason: "Closed that day", refundNote: "Refunded: host rejected booking - Closed that day", refundKey: "rf_reject", refund: 2832 }, openedAt) },
    });
    expect(await CancellationService.finishCancellations()).toContainEqual({ id: reservation.id, status: "finished" });
    const done = await documents(reservation.id);
    expect(done.reservation).toMatchObject({ status: "CANCELLED", refundAmount: 2832, cancellationOpenedAt: null });
    expect(done.refunds).toMatchObject([{ amount: 2832 }]);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED" });
  });

  it("a declined request whose refund is still processing gets one refund voucher, only once it is confirmed", async () => {
    const { owner, reservation } = await booking("pending-decline", { status: "PENDING_APPROVAL", startsInHours: 100 });
    refundCalls.mockResolvedValueOnce("PENDING");
    refundStatus.mockResolvedValue("PENDING");
    await ReservationService.decline(reservation.id, owner.id, "Closed that day");
    expect((await documents(reservation.id)).refunds).toHaveLength(0);
    refundStatus.mockResolvedValue("SUCCESS");
    await CancellationService.finishCancellations(50, new Date(Date.now() + 6 * 60 * 1000));
    const done = await documents(reservation.id);
    expect(done.refunds).toMatchObject([{ amount: 2832 }]);
    expect(done.reservation).toMatchObject({ status: "CANCELLED", cancellationOpenedAt: null });
  });

  it("a refused refund with nothing returned yet undoes the cancellation, and the next attempt uses a new refund key", async () => {
    const { customer, reservation, base } = await booking("refused-cancel", { startsInHours: 100 });
    refundCalls.mockRejectedValueOnce(Object.assign(new Error("Cashfree Refund API Error: insufficient balance"), { rejected: true }));
    await expect(CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } })).rejects.toThrow(/insufficient balance/);
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).toMatchObject({ status: "CONFIRMED", cancelledAt: null, cancellationRefundDue: null });

    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    const [first, second] = refundCalls.mock.calls.map(([input]) => input.refund_id);
    expect(second).not.toBe(first);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED", refundedAmount: 2832 });
  });

  it("a goodwill refund after a no-show that leaves less than the 20% commission pays the studio nothing and never fails the payout run", async () => {
    const { customer, reservation, base } = await noShowBooking("noshow-goodwill");
    await CancellationService.refund({ reservationId: reservation.id, amount: 2532, reason: "Studio was locked", actorId: customer.id, idempotencyKey: crypto.randomUUID() });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 2532, payoutAmountToOwner: 0, payoutDueAt: null });
  });

  it("customer withdraws an unapproved request: one full refund voucher, booking cancelled", async () => {
    const { customer, reservation } = await booking("pending", { status: "PENDING_APPROVAL", startsInHours: 100 });
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "CANCELLED", refundAmount: 2832 });
    expect(after.refunds.map((voucher) => voucher.amount)).toEqual([2832]);
  });
});

describe("supplementary invoices and goodwill refunds", () => {
  it("a charge after the final invoice gets a supplementary invoice; refunds come newest first, as credit notes once invoiced", async () => {
    const { customer, reservation, base } = await booking("goodwill", { status: "COMPLETED", startsInHours: -5 });
    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const extension = await prisma.transaction.create({
      data: {
        userId: customer.id, listingId: reservation.listingId, reservationId: reservation.id, bookingId: reservation.bookingId,
        amount: 708, status: "SUCCESS", purpose: "ADDITIONAL_CHARGE", cfOrderId: `qa_cancel_order_extra_${reservation.id}`, gstOwnedBy: "STUDIO",
        metadata: { type: "SERVICE" },
      },
    });
    trackCreated("transaction", extension.id);
    await prisma.additionalCharge.create({ data: { reservationId: reservation.id, type: "SERVICE", items: [{ name: "Lights", qty: 1, unitPrice: 708 }], totalAmount: 708, status: "PAID", transactions: { connect: { id: extension.id } } } });

    const supplementary = (await InvoiceService.ensureCustomerInvoiceForTransaction(extension.id)).invoice;
    expect(supplementary).toMatchObject({ documentType: "SUPPLEMENTARY_INVOICE", totalAmount: 708 });
    expect(supplementary.invoiceNumber).toMatch(/^SI[0-9A-Z]{4}-\d{4}-\d{3,}$/);

    await CancellationService.refund({ reservationId: reservation.id, amount: 900, reason: "Air conditioning failed", actorId: customer.id, idempotencyKey: crypto.randomUUID() });
    expect(refundCalls.mock.calls.map(([input]) => input.refund_amount)).toEqual([708, 192]);
    const creditNotes = await prisma.invoice.findMany({ where: { reservationId: reservation.id, documentType: "CREDIT_NOTE" }, orderBy: { totalAmount: "asc" } });
    expect(creditNotes.map((note) => [note.linkedInvoiceId, note.totalAmount, note.pendingRecipientReversal])).toEqual([
      [(await prisma.invoice.findFirstOrThrow({ where: { reservationId: reservation.id, documentType: "CUSTOMER_STUDIO_TAX_INVOICE" } })).id, 192, false],
      [supplementary.id, 708, false],
    ]);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: 192 });
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBe(900);

    await expect(CancellationService.refund({ reservationId: reservation.id, amount: 2700, reason: "Too much", actorId: customer.id, idempotencyKey: crypto.randomUUID() })).rejects.toThrow(/left to refund/);
    await prisma.additionalCharge.deleteMany({ where: { reservationId: reservation.id } });
  });

  it("a partial refund before the invoice is a refund voucher, and the final invoice bills only what is kept", async () => {
    const { customer, reservation, receipt } = await booking("partial-before", { status: "COMPLETED", startsInHours: -5 });
    await CancellationService.refund({ reservationId: reservation.id, amount: 1180, reason: "Started an hour late", actorId: customer.id, idempotencyKey: crypto.randomUUID() });
    await CancellationService.refund({ reservationId: reservation.id, amount: 118, reason: "Props missing", actorId: customer.id, idempotencyKey: crypto.randomUUID() });
    const refunds = await prisma.paymentVoucher.findMany({ where: { reservationId: reservation.id, voucherType: "REFUND_VOUCHER" }, orderBy: { createdAt: "asc" } });
    expect(refunds.map((voucher) => [voucher.amount, voucher.linkedVoucherId])).toEqual([[1180, receipt.id], [118, receipt.id]]);

    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const [invoice] = await prisma.invoice.findMany({ where: { reservationId: reservation.id } });
    expect(invoice).toMatchObject({ totalAmount: 1534, taxableValue: 1300 });
  });
});

describe("older bookings, cancelled and refunded by staff", () => {
  /** The payout fields a legacy payment always has, so its recorded GST status counts. */
  async function legacyBooking(name: string, fixture: Fixture) {
    const created = await booking(name, fixture);
    await prisma.transaction.update({ where: { id: created.base.id }, data: { payoutAmountToOwner: 1 } });
    await asLegacyBooking(created.reservation.id);
    return { ...created, staff: { id: created.owner.id, staff: true } };
  }

  it("only staff can cancel one: half refunded, the rest invoiced, the studio paid its share of the fee", async () => {
    const { customer, reservation, base, staff } = await legacyBooking("legacy-half", { startsInHours: 30 });
    await expect(CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } })).rejects.toThrow(/can no longer be cancelled/);

    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: staff });
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "PARTIALLY_REFUNDED", refundAmount: 1416 });
    expect(after.refunds.map((voucher) => voucher.amount)).toEqual([1416]);
    expect(after.invoices).toHaveLength(1);
    expect(after.invoices[0]).toMatchObject({ documentType: "CUSTOMER_STUDIO_TAX_INVOICE", totalAmount: 1416 });
    const paid = await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } });
    expect(paid).toMatchObject({ refundedAmount: 1416, payoutAmountToOwner: 936 });
    expect(paid.payoutDueAt).toBeInstanceOf(Date);
  });

  it("a refund after the invoice gets a credit note, with a warning and no GST once the deadline has passed", async () => {
    const { reservation, staff } = await legacyBooking("legacy-credit-note", { status: "COMPLETED", startsInHours: -5 });
    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const refund = (amount: number) => CancellationService.refund({ reservationId: reservation.id, amount, reason: "Air conditioning failed", actorId: staff.id, idempotencyKey: crypto.randomUUID() });
    expect(await CancellationService.refundQuote(reservation.id)).toMatchObject({ refundable: 2832, creditNotePastLimit: false, blockedReason: null });
    await refund(1180);

    await prisma.invoice.updateMany({ where: { reservationId: reservation.id, documentType: "CUSTOMER_STUDIO_TAX_INVOICE" }, data: { issuedAt: new Date("2024-05-10T00:00:00.000Z") } });
    expect(await CancellationService.refundQuote(reservation.id)).toMatchObject({ refundable: 1652, creditNotePastLimit: true });
    expect(await CancellationService.quote(reservation.id, "MISREPRESENTATION", staff)).toMatchObject({ creditNotePastLimit: true });
    await refund(118);

    const creditNotes = await prisma.invoice.findMany({ where: { reservationId: reservation.id, documentType: "CREDIT_NOTE" }, orderBy: { totalAmount: "desc" } });
    expect(creditNotes).toMatchObject([
      { totalAmount: 1180, taxableValue: 1000, gstAmount: 180, sellerGstin: STUDIO_GSTIN, financialCreditNote: false },
      { totalAmount: 118, gstAmount: 0, sellerGstin: STUDIO_GSTIN, financialCreditNote: true },
    ]);
  });
});

describe("payments for an extension or charge that was already closed", () => {
  async function latePayment(name: string, purpose: "EXTENSION" | "ADDITIONAL_CHARGE") {
    const fixture = await booking(name, { startsInHours: 100 });
    const { customer, reservation } = fixture;
    const request = purpose === "EXTENSION"
      ? { extensionRequestId: (await prisma.extensionRequest.create({ data: { reservationId: reservation.id, durationMinutes: 60, oldEndTime: "1:00 PM", requestedEndTime: "2:00 PM", extraAmount: 590, status: "CANCELLED", expiresAt: new Date() } })).id }
      : { additionalChargeId: (await prisma.additionalCharge.create({ data: { reservationId: reservation.id, type: "SERVICE", items: [{ name: "Lights", qty: 1, unitPrice: 590 }], totalAmount: 590, status: "CANCELLED" } })).id };
    const payment = await prisma.transaction.create({
      data: {
        userId: customer.id, listingId: reservation.listingId, reservationId: reservation.id, bookingId: reservation.bookingId, ...request,
        amount: 590, status: "CANCELLED", purpose, cfOrderId: `qa_late_${name}_${reservation.id}`, gstOwnedBy: "STUDIO", metadata: { type: "SERVICE" },
      },
    });
    trackCreated("transaction", payment.id);
    return { ...fixture, payment };
  }
  const state = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, include: { extensionRequest: true, additionalCharge: true } });

  it("refunds a late extension payment in full, once, and leaves the booking alone", async () => {
    const { reservation, base, payment } = await latePayment("ext", "EXTENSION");
    await PostBookingService.applyExtensionPayment(payment.id);
    await PostBookingService.applyExtensionPayment(payment.id);

    expect(await state(payment.id)).toMatchObject({ status: "REFUNDED", refundedAmount: 590, payoutDueAt: null, extensionRequest: { status: "PAYMENT_REVIEW_REQUIRED" } });
    expect(refundCalls.mock.calls.map(([input]) => input.refund_amount)).toEqual([590]);
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "CONFIRMED", endTime: reservation.endTime });
    expect(after.refunds.map((voucher) => [voucher.amount, voucher.status])).toEqual([[590, "EMAIL_SENT"]]);
    expect(await state(base.id)).toMatchObject({ status: "SUCCESS" });
    await prisma.extensionRequest.deleteMany({ where: { reservationId: reservation.id } });
  });

  it("a late charge payment whose refund failed is refunded by the sweep", async () => {
    const { reservation, payment } = await latePayment("charge", "ADDITIONAL_CHARGE");
    refundCalls.mockResolvedValueOnce("FAILED");
    await PostBookingService.applyAdditionalChargePayment(payment.id);
    expect(await state(payment.id)).toMatchObject({ status: "SUCCESS", refundedAmount: null, additionalCharge: { status: "PAYMENT_REVIEW_REQUIRED" } });

    await refundUnappliedPayments();
    expect(await state(payment.id)).toMatchObject({ status: "REFUNDED", refundedAmount: 590 });
    await prisma.additionalCharge.deleteMany({ where: { reservationId: reservation.id } });
  });
});
