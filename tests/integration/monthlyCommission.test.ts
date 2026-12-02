import crypto from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { getCurrentMonthToDatePeriod, InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { addCommissionCredits, releaseCommissionCredits } from "@/lib/payout/commissionCredits";
import { payoutGstOwner } from "@/lib/payout/ownerPayout";
import { recordStudioRecovery } from "@/lib/payout/recovery";
import { PayoutService } from "@/lib/payout/service";
import { payoutTransactionSelect, transactionPayoutFields } from "@/lib/payout/transactionPayout";
import { CancellationService } from "@/lib/reservation/cancellation";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { validGstin } from "../support/gstin";
import { trackCreated } from "../support/run-state";

const STUDIO_GSTIN = validGstin("29", "ABCCA1234F");
const HOUR = 60 * 60 * 1000;
const reservationIds: string[] = [];

afterAll(async () => {
  const recoveries = await prisma.studioRecovery.findMany({ where: { reservationId: { in: reservationIds } }, select: { id: true } });
  await prisma.recoveryDeduction.deleteMany({ where: { recoveryId: { in: recoveries.map((recovery) => recovery.id) } } });
  await prisma.paymentRefund.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.studioRecovery.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.auditLog.deleteMany({ where: { resource: "Reservation", resourceId: { in: reservationIds } } });
  await prisma.reservationChatMessage.deleteMany({ where: { reservationId: { in: reservationIds } } });
});

const october = { periodStart: new Date("2026-09-30T18:30:00.000Z"), periodEnd: new Date("2026-10-31T18:29:59.999Z") };

function thisMonth() {
  const start = getCurrentMonthToDatePeriod().start;
  const ist = new Date(start.getTime() + 330 * 60 * 1000);
  return { periodStart: start, periodEnd: new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1) - 330 * 60 * 1000 - 1) };
}

function istSlot(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60 * 1000).toISOString();
  return { startDate: new Date(`${ist.slice(0, 10)}T00:00:00.000Z`), time: ist.slice(11, 16) };
}

/** A paid V2 booking at a GST studio in Karnataka, its payout breakdown stored as at payment. */
async function gstStudioBooking(name: string, params: { startsInHours: number; status: "CONFIRMED" | "COMPLETED" }) {
  const suffix = `${name}-${Date.now()}`;
  const user = async (role: "OWNER" | "CUSTOMER") => {
    const created = await prisma.user.create({
      data: { name: `QA commission ${role.toLowerCase()} ${suffix}`, email: qaEmail(role === "OWNER" ? "owner" : "customer", `commission-${role}-${suffix}`), phone: qaPhone(role === "OWNER" ? "owner" : "customer"), role },
    });
    trackCreated("user", created.id);
    return created;
  };
  const [owner, customer] = [await user("OWNER"), await user("CUSTOMER")];
  const paymentDetails = await prisma.paymentDetails.create({
    data: { userId: owner.id, accountHolderName: "QA Owner", bankName: "QA Bank", accountNumber: "1234567890", ifscCode: "HDFC0001234", companyName: `QA Commission Studio Pvt Ltd ${suffix}`, gstin: STUDIO_GSTIN },
  });
  trackCreated("paymentDetails", paymentDetails.id);
  const listing = await prisma.listing.create({
    data: {
      slug: `qa-commission-${suffix}`.toLowerCase(), title: `QA Commission Studio ${suffix}`, description: "<p>QA commission studio</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"], category: "Indoor Studio", locationValue: "Bengaluru",
      actualLocation: { display_name: "Bengaluru, Karnataka", state: "Karnataka" }, propertyStateCode: "29", price: 1200, userId: owner.id,
      amenities: [], otherAmenities: [], addons: [], operationalDays: { start: "Mon", end: "Sun" }, operationalHours: { start: "12:00 AM", end: "11:59 PM" },
      minimumBookingHours: 1, maximumPax: 10, instantBooking: true, type: ["Photography"], terms: true, status: "VERIFIED", active: false, hasSets: false, setsHaveSamePrice: false,
    },
  });
  trackCreated("listing", listing.id);

  const start = istSlot(new Date(Date.now() + params.startsInHours * HOUR));
  const end = istSlot(new Date(Date.now() + (params.startsInHours + 2) * HOUR));
  const reservation = await prisma.reservation.create({
    data: {
      userId: customer.id, listingId: listing.id, bookingId: `BKG-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      startDate: start.startDate, startTime: start.time, endTime: end.time, totalPrice: 2832, status: params.status,
      ...(params.status === "COMPLETED" ? { completedAt: new Date() } : {}),
      invoiceFlow: "V2", sellerType: "STUDIO", sellerGstin: STUDIO_GSTIN, sellerLegalName: paymentDetails.companyName, sellerStateCode: "29",
    },
    include: { listing: true },
  });
  trackCreated("reservation", reservation.id);
  reservationIds.push(reservation.id);

  const base = await prisma.transaction.create({
    data: {
      userId: customer.id, listingId: listing.id, reservationId: reservation.id, bookingId: reservation.bookingId, amount: 2832, status: "SUCCESS",
      purpose: "BASE_BOOKING", cfOrderId: `qa_commission_order_${suffix}`, cfTxnRef: `qa_commission_${suffix}`, gstOwnedBy: "STUDIO", baseAmountBeforeGst: 2400,
      metadata: { note: "qa commission base" }, createdAt: new Date(Date.now() - 2 * HOUR),
    },
    select: payoutTransactionSelect,
  });
  trackCreated("transaction", base.id);
  const fields = await transactionPayoutFields(prisma, { reservation, transaction: base, legacyGstOwner: () => payoutGstOwner(base, null) });
  await prisma.transaction.update({ where: { id: base.id }, data: fields });
  await PaymentVoucherService.ensureReceiptVoucherForTransaction(base.id);
  return { owner, customer, reservation, base };
}

/** Runs the production month-end job for a period (emails off, this owner only) and returns the owner's V2 commission documents of that month. */
async function monthEnd(ownerId: string, period: { periodStart: Date; periodEnd: Date }) {
  await InvoiceService.processMonthlyOwnerInvoices({ ...period, sendEmails: false, ownerIds: [ownerId] });
  const documents = await prisma.invoice.findMany({
    where: { userId: ownerId, invoiceFlow: "V2", recipientType: "OWNER", periodStart: { gte: period.periodStart, lte: period.periodEnd } },
    orderBy: { createdAt: "asc" },
  });
  documents.forEach((document) => trackCreated("invoice", document.id));
  return documents;
}

describe("V2 monthly commission documents (plan 8)", () => {
  it("a cancellation fee is billed at 20% in the month its cancellation invoice is issued, once per owner and month", async () => {
    const { owner, customer, reservation, base } = await gstStudioBooking("cxl-fee", { startsInHours: 48, status: "CONFIRMED" });
    await CancellationService.cancel({ reservationId: reservation.id, kind: "CUSTOMER", actor: { id: customer.id, staff: false } });

    const period = thisMonth();
    const first = await monthEnd(owner.id, period);
    const rerun = await monthEnd(owner.id, period);
    expect(first).toHaveLength(1);
    expect(rerun.map((document) => document.id)).toEqual([first[0].id]);
    expect(first[0]).toMatchObject({
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
      invoiceFlow: "V2",
      recipientType: "OWNER",
      recipientGstin: STUDIO_GSTIN,
      placeOfSupplyStateCode: "29",
      sellerGstin: ARKANET_VENTURES_GST.gstin,
      amount: 480,
      igstAmount: 86.4,
      totalAmount: 566.4,
      commissionLines: [{ transactionId: base.id, reservationId: reservation.id, commission: 480 }],
    });
    expect(first[0].issuedAt?.toISOString()).toBe(period.periodEnd.toISOString());
    expect(first[0].invoiceNumber).toMatch(/^CC-\d{4}-\d{3,}$/);
    expect(await monthEnd(owner.id, october)).toEqual([]);
  });

  it("a credit note after the month's commission invoice gives the owner a commission credit note the next month", async () => {
    const { owner, customer, reservation, base } = await gstStudioBooking("cn-after", { startsInHours: -5, status: "COMPLETED" });
    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const finalInvoice = await prisma.invoice.findFirstOrThrow({ where: { reservationId: reservation.id, documentType: "CUSTOMER_STUDIO_TAX_INVOICE" } });
    await prisma.invoice.update({ where: { id: finalInvoice.id }, data: { issuedAt: new Date("2026-10-15T06:30:00.000Z") } });

    const [commissionInvoice, ...rest] = await monthEnd(owner.id, october);
    expect(rest).toHaveLength(0);
    expect(commissionInvoice).toMatchObject({ documentType: "OWNER_MONTHLY_COMMISSION_INVOICE", amount: 288, igstAmount: 51.84 });

    await CancellationService.refund({ reservationId: reservation.id, amount: 1416, reason: "Air conditioning failed", actorId: customer.id, idempotencyKey: crypto.randomUUID() });
    const customerCreditNote = await prisma.invoice.findFirstOrThrow({ where: { reservationId: reservation.id, documentType: "CREDIT_NOTE" } });
    trackCreated("invoice", customerCreditNote.id);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).metadata).toMatchObject({ payoutBreakdown: { commission: 144 } });

    expect((await monthEnd(owner.id, october)).map((document) => document.id)).toEqual([commissionInvoice.id]);
    const next = await monthEnd(owner.id, thisMonth());
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      documentType: "CREDIT_NOTE",
      recipientType: "OWNER",
      invoiceFlow: "V2",
      linkedInvoiceId: commissionInvoice.id,
      amount: 144,
      igstAmount: 25.92,
      totalAmount: 169.92,
      financialCreditNote: false,
      pendingRecipientReversal: true,
      commissionLines: [{ transactionId: base.id, commission: 144 }],
      payoutCreditDue: 0,
    });
    expect(next[0].invoiceNumber).toMatch(/^CNCC-\d{4}-\d{3,}$/);
    expect(await monthEnd(owner.id, thisMonth())).toHaveLength(1);
  });

  it("a credit note without a refund after the payout gives a commission credit note and a credit on the next payout", async () => {
    const { owner, reservation, base } = await gstStudioBooking("cn-no-refund", { startsInHours: -5, status: "COMPLETED" });
    await InvoiceService.issueBookingEndInvoices(reservation.id);
    const finalInvoice = await prisma.invoice.findFirstOrThrow({ where: { reservationId: reservation.id, documentType: "CUSTOMER_STUDIO_TAX_INVOICE" } });
    await prisma.invoice.update({ where: { id: finalInvoice.id }, data: { issuedAt: new Date("2026-10-15T06:30:00.000Z") } });
    const [commissionInvoice] = await monthEnd(owner.id, october);
    await PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id, reference: "UTR-CN" });

    const creditNote = await InvoiceService.issueCreditNote({ invoiceId: finalInvoice.id, transactionId: base.id, amount: 1416, reason: "Pricing error", refundKey: `qa_cn_${base.id}` });
    trackCreated("invoice", creditNote.id);
    const [commissionCredit] = await monthEnd(owner.id, thisMonth());
    expect(commissionCredit).toMatchObject({ documentType: "CREDIT_NOTE", linkedInvoiceId: commissionInvoice.id, amount: 144, igstAmount: 25.92, payoutCreditDue: 169.92, payoutCreditPaid: 0 });

    const addCredits = (limit = 2832) => prisma.$transaction((tx) => addCommissionCredits(tx, { ownerId: owner.id, transactionId: base.id, limit }));
    const owed = await addCredits();
    expect(owed).toMatchObject({ total: 169.92, credits: [{ invoiceId: commissionCredit.id, amount: 169.92 }], line: { label: "Commission credit", amount: 169.92 } });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: commissionCredit.id } })).payoutCreditPaid).toBe(169.92);
    expect((await addCredits()).total).toBe(169.92);
    await prisma.$transaction((tx) => releaseCommissionCredits(tx, base.id));
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: commissionCredit.id } })).payoutCreditPaid).toBe(0);

    // An order that can carry only 100 more takes 100 of the credit; the rest stays owed for a later payout.
    expect(await addCredits(100)).toMatchObject({ total: 100, credits: [{ invoiceId: commissionCredit.id, amount: 100 }] });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: commissionCredit.id } })).payoutCreditPaid).toBe(100);
    await prisma.$transaction((tx) => releaseCommissionCredits(tx, base.id));
  });
});

describe("manual payouts", () => {
  it("deduct an outstanding recovery the same way automatic splits do", async () => {
    const { owner, reservation, base } = await gstStudioBooking("manual-recovery", { startsInHours: -5, status: "COMPLETED" });
    await recordStudioRecovery({ ownerId: owner.id, reservationId: reservation.id, amount: 500, reason: "Rebooking cost", createdById: owner.id });

    const result = await PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id, reference: "UTR123" });
    expect(result).toMatchObject({ payout: 2477.76, recovery: 500, netPayout: 1977.76 });
    expect(await prisma.studioRecovery.findUniqueOrThrow({ where: { reservationId: reservation.id } })).toMatchObject({ recoveredAmount: 500 });
    const paid = await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } });
    expect(paid.payoutDoneAt).toBeInstanceOf(Date);
    expect(paid.metadata).toMatchObject({ manualPayout: { reference: "UTR123" }, recoveryDeductions: [{ amount: 500 }] });
    await expect(PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id })).rejects.toThrow(/already marked/);
  });
});
