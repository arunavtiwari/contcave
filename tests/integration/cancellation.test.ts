import crypto from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { cfCreateRefund } from "@/lib/cashfree/cashfree";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { reserveRecoveries } from "@/lib/payout/recovery";
import { CancellationService } from "@/lib/reservation/cancellation";
import { ReservationService } from "@/lib/reservation/service";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { trackCreated } from "../support/run-state";

vi.mock("@/lib/cashfree/cashfree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cashfree/cashfree")>()),
  cfCreateRefund: vi.fn(async (input: { refund_id: string; refund_amount: number }) => ({ ...input, status: "SUCCESS" })),
}));

const refundCalls = vi.mocked(cfCreateRefund);
const STUDIO_GSTIN = "29ABCCA1234F1Z5";
const HOUR = 60 * 60 * 1000;
const reservationIds: string[] = [];
const ownerIds: string[] = [];

beforeEach(() => refundCalls.mockClear());

afterAll(async () => {
  await prisma.studioRecovery.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.auditLog.deleteMany({ where: { resource: "Reservation", resourceId: { in: reservationIds } } });
  await prisma.reservationChatMessage.deleteMany({ where: { reservationId: { in: reservationIds } } });
});

/** IST date key and 24-hour time label of an instant, as bookings store them. */
function istSlot(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60 * 1000).toISOString();
  return { startDate: new Date(`${ist.slice(0, 10)}T00:00:00.000Z`), time: ist.slice(11, 16) };
}

type Fixture = { sellerType?: "STUDIO" | "ARKANET"; startsInHours: number; status?: "CONFIRMED" | "COMPLETED" | "PENDING_APPROVAL"; businessGstin?: string };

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
      ...(sellerType === "STUDIO" ? { companyName: `QA Cancel Studio Pvt Ltd ${suffix}`, gstin: STUDIO_GSTIN } : {}),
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
      ...(fixture.status === "COMPLETED" ? { completedAt: new Date() } : {}),
      billingSnapshot: fixture.businessGstin ? { companyName: "QA Buyer Pvt Ltd", gstin: fixture.businessGstin, billingAddress: "12 MG Road, Bengaluru, Karnataka" } : undefined,
      invoiceFlow: "V2",
      sellerType,
      ...(sellerType === "STUDIO"
        ? { sellerGstin: STUDIO_GSTIN, sellerLegalName: paymentDetails.companyName, sellerStateCode: "29" }
        : { sellerGstin: "09ACGFA5238G1ZE", sellerLegalName: "Arkanet Ventures LLP", sellerStateCode: "09" }),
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

describe("cancelling confirmed V2 bookings (plan section 4)", () => {
  it("customer cancels 72+ hours before: full refund on one refund voucher, no invoice, studio paid nothing", async () => {
    const { customer, reservation, base, receipt } = await booking("full", { startsInHours: 100 });
    const quote = await CancellationService.quote(reservation.id, "CUSTOMER", { id: customer.id, staff: false });
    expect(quote).toMatchObject({ paid: 2832, refund: 2832, refundPercent: 100, bookingValue: 2400, blockedReason: null });

    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    const after = await documents(reservation.id);
    expect(after.reservation).toMatchObject({ status: "REFUNDED", refundAmount: 2832, refundNote: "Cancelled by the customer" });
    expect(after.reservation.cancelledAt).toBeInstanceOf(Date);
    expect(after.reservation.refundRecordedAt).toBeInstanceOf(Date);
    expect(after.invoices).toHaveLength(0);
    expect(after.refunds).toHaveLength(1);
    expect(after.refunds[0]).toMatchObject({ amount: 2832, linkedVoucherId: receipt.id, gstAmount: 432, sellerGstin: STUDIO_GSTIN, status: "EMAIL_SENT" });
    expect(refundCalls).toHaveBeenCalledWith(expect.objectContaining({ refund_amount: 2832, refund_id: `rf_cxl_${base.id}` }));
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "REFUNDED", refundedAmount: 2832, payoutDueAt: null });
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

  it("customer cancels 24–72 hours before at a non-GST studio: ContCave invoices the ₹1,416 kept and pays the studio 720", async () => {
    const { customer, reservation, base } = await booking("half-nongst", { sellerType: "ARKANET", startsInHours: 30 });
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });
    const after = await documents(reservation.id);
    expect(after.refunds.map((voucher) => voucher.amount)).toEqual([1416]);
    expect(after.invoices).toHaveLength(1);
    expect(after.invoices[0]).toMatchObject({ documentType: "CUSTOMER_ARKANET_TAX_INVOICE", totalAmount: 1416, igstAmount: 216 });
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ payoutAmountToOwner: 720, gstOwnedBy: "ARKANET" });
  });

  it("customer cancels under 24 hours: no refund, tax invoice for the full amount, payouts 2,251.20 and 1,920", async () => {
    for (const [sellerType, payout] of [["STUDIO", 2251.2], ["ARKANET", 1920]] as const) {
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
    const { owner, reservation, base } = await booking("noshow", { startsInHours: -1 });
    await ReservationService.markNoShow(reservation.id, owner.id);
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
  });

  it("misrepresentation after the invoice: credit note against it (pending reversal for a business), recovery deducted from the next payout", async () => {
    const { owner, reservation, base } = await booking("misrep", { status: "COMPLETED", startsInHours: -5, businessGstin: "27AAACB1234C1Z5" });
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

    const first = await reserveRecoveries(owner.id, 600);
    expect(first).toMatchObject({ total: 600 });
    const second = await reserveRecoveries(owner.id, 2000);
    expect(second.total).toBe(400);
    await second.release();
    expect(await prisma.studioRecovery.findUnique({ where: { reservationId: reservation.id } })).toMatchObject({ recoveredAmount: 600 });
  });

  it("refuses to cancel once the studio's payout was sent", async () => {
    const { customer, reservation, base } = await booking("paid-out", { startsInHours: 100 });
    await prisma.transaction.update({ where: { id: base.id }, data: { payoutSplitAt: new Date() } });
    expect((await CancellationService.quote(reservation.id, "CUSTOMER", { id: customer.id, staff: false })).blockedReason).toMatch(/already been paid/);
    await expect(CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } })).rejects.toThrow(/already been paid/);
    expect((await documents(reservation.id)).reservation.status).toBe("CONFIRMED");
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

    await CancellationService.refund({ reservationId: reservation.id, amount: 900, reason: "Air conditioning failed", actorId: customer.id });
    expect(refundCalls.mock.calls.map(([input]) => input.refund_amount)).toEqual([708, 192]);
    const creditNotes = await prisma.invoice.findMany({ where: { reservationId: reservation.id, documentType: "CREDIT_NOTE" }, orderBy: { totalAmount: "asc" } });
    expect(creditNotes.map((note) => [note.linkedInvoiceId, note.totalAmount, note.pendingRecipientReversal])).toEqual([
      [(await prisma.invoice.findFirstOrThrow({ where: { reservationId: reservation.id, documentType: "CUSTOMER_STUDIO_TAX_INVOICE" } })).id, 192, false],
      [supplementary.id, 708, false],
    ]);
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ status: "SUCCESS", refundedAmount: 192 });
    expect((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).refundAmount).toBe(900);

    await expect(CancellationService.refund({ reservationId: reservation.id, amount: 2700, reason: "Too much", actorId: customer.id })).rejects.toThrow(/left to refund/);
    await prisma.additionalCharge.deleteMany({ where: { reservationId: reservation.id } });
  });

  it("a partial refund before the invoice is a refund voucher, and the final invoice bills only what is kept", async () => {
    const { customer, reservation, receipt } = await booking("partial-before", { status: "COMPLETED", startsInHours: -5 });
    await CancellationService.refund({ reservationId: reservation.id, amount: 1180, reason: "Started an hour late", actorId: customer.id });
    await CancellationService.refund({ reservationId: reservation.id, amount: 118, reason: "Props missing", actorId: customer.id });
    const refunds = await prisma.paymentVoucher.findMany({ where: { reservationId: reservation.id, voucherType: "REFUND_VOUCHER" }, orderBy: { createdAt: "asc" } });
    expect(refunds.map((voucher) => [voucher.amount, voucher.linkedVoucherId])).toEqual([[1180, receipt.id], [118, receipt.id]]);

    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const [invoice] = await prisma.invoice.findMany({ where: { reservationId: reservation.id } });
    expect(invoice).toMatchObject({ totalAmount: 1534, taxableValue: 1300 });
  });
});
