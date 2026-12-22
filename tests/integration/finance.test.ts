import crypto from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { financeRegisterSections } from "@/lib/admin/financeRegister";
import { creditNoteTargets, issueManualCreditNote, previewManualCreditNote } from "@/lib/admin/manualCreditNote";
import type { ManualCreditNoteInput } from "@/lib/admin/manualCreditNoteForm";
import { cfCreateRefund } from "@/lib/cashfree/cashfree";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { transactionPayoutFields } from "@/lib/payout/transactionPayout";
import { can, rolesWith } from "@/lib/user/permissions";
import { UserRole } from "@/types/user";

import { createStaffUserFixture, prisma, qaEmail, qaPhone } from "../support/db";
import { validGstin } from "../support/gstin";
import { trackCreated } from "../support/run-state";

const refundCalls = vi.mocked(cfCreateRefund);
const STUDIO_GSTIN = validGstin("29", "ABCCA1234F");
const HOUR = 60 * 60 * 1000;
const creditNoteIds: string[] = [];

beforeEach(() => refundCalls.mockClear());

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { action: "CREDIT_NOTE_ISSUED_MANUALLY", resourceId: { in: creditNoteIds } } });
});

/** A completed V2 GST-studio booking of ₹2,832 (₹2,400 + GST) with its receipt voucher and final tax invoice. */
async function invoicedBooking(name: string, options: { businessGstin?: string; offline?: boolean } = {}) {
  const suffix = `${name}-${Date.now()}`;
  const user = async (role: "OWNER" | "CUSTOMER") => {
    const created = await prisma.user.create({
      data: { name: `QA finance ${role.toLowerCase()} ${suffix}`, email: qaEmail(role === "OWNER" ? "owner" : "customer", `finance-${role}-${suffix}`), phone: qaPhone(role === "OWNER" ? "owner" : "customer"), role },
    });
    trackCreated("user", created.id);
    return created;
  };
  const [owner, customer] = [await user("OWNER"), await user("CUSTOMER")];
  const paymentDetails = await prisma.paymentDetails.create({
    data: { userId: owner.id, accountHolderName: "QA Owner", bankName: "QA Bank", accountNumber: "1234567890", ifscCode: "HDFC0001234", companyName: `QA Finance Studio Pvt Ltd ${suffix}`, gstin: STUDIO_GSTIN },
  });
  trackCreated("paymentDetails", paymentDetails.id);
  const listing = await prisma.listing.create({
    data: {
      slug: `qa-finance-${suffix}`.toLowerCase(),
      title: `QA Finance Studio ${suffix}`,
      description: "<p>QA finance studio</p>",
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
  const reservation = await prisma.reservation.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      bookingId: `BKG-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      startDate: new Date(Date.now() - 6 * HOUR),
      startTime: "10:00",
      endTime: "12:00",
      totalPrice: 2832,
      status: "COMPLETED",
      completedAt: new Date(Date.now() - 2 * HOUR),
      billingSnapshot: options.businessGstin ? { companyName: "QA Buyer Pvt Ltd", gstin: options.businessGstin, billingAddress: "12 MG Road, Bengaluru, Karnataka" } : undefined,
      invoiceFlow: "V2",
      sellerType: "STUDIO",
      sellerGstin: STUDIO_GSTIN,
      sellerLegalName: paymentDetails.companyName,
      sellerStateCode: "29",
    },
  });
  trackCreated("reservation", reservation.id);
  const base = await prisma.transaction.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      reservationId: reservation.id,
      bookingId: reservation.bookingId,
      amount: 2832,
      status: "SUCCESS",
      purpose: "BASE_BOOKING",
      ...(options.offline ? { paymentMethod: "Bank transfer" } : { cfOrderId: `qa_finance_order_${suffix}`, cfTxnRef: `qa_finance_${suffix}` }),
      gstOwnedBy: "STUDIO",
      baseAmountBeforeGst: 2400,
      createdAt: new Date(Date.now() - 8 * HOUR),
    },
  });
  trackCreated("transaction", base.id);
  await PaymentVoucherService.ensureReceiptVoucherForTransaction(base.id);
  const issued = await InvoiceService.issueBookingEndInvoices(reservation.id);
  expect(issued.every((result) => result.ok)).toBe(true);
  const invoice = await prisma.invoice.findFirstOrThrow({ where: { reservationId: reservation.id, documentType: "CUSTOMER_STUDIO_TAX_INVOICE" } });
  return { reservation, base, invoice };
}

const input = (invoiceId: string, overrides: Partial<ManualCreditNoteInput> = {}): ManualCreditNoteInput => ({
  invoiceId,
  taxableAmount: 1000,
  reason: "goodwill",
  details: "The air conditioning failed for an hour",
  refund: false,
  sendEmail: false,
  ...overrides,
});

async function issue(invoiceId: string, actorId: string, overrides: Partial<ManualCreditNoteInput> = {}) {
  const result = await issueManualCreditNote({ ...input(invoiceId, overrides), idempotencyKey: crypto.randomUUID() }, actorId);
  const notes = await prisma.invoice.findMany({ where: { invoiceNumber: { in: result.creditNotes } } });
  creditNoteIds.push(...notes.map((note) => note.id));
  return notes;
}

describe("TCS and TDS in the document register", () => {
  it("reports TCS in the session's month and TDS, with the year's earlier bookings, in the month the booking ended", async () => {
    const letter = () => String.fromCharCode(65 + crypto.randomInt(26));
    const pan = `${letter()}${letter()}${letter()}P${letter()}${String(crypto.randomInt(10_000)).padStart(4, "0")}${letter()}`;
    const gstin = validGstin("29", pan);
    const { reservation, base } = await invoicedBooking("register");
    const paidAt = new Date("2026-10-30T06:00:00.000Z");
    const ended = await prisma.reservation.update({
      where: { id: reservation.id },
      data: { sellerGstin: gstin, startDate: new Date("2026-10-31T00:00:00.000Z"), completedAt: new Date("2026-11-02T06:00:00.000Z") },
      include: { listing: { select: { userId: true, propertyStateCode: true } } },
    });
    const earlier = await prisma.transaction.create({
      data: { userId: base.userId, listingId: base.listingId, amount: 708_000, status: "SUCCESS", purpose: "BASE_BOOKING", gstOwnedBy: "STUDIO", baseAmountBeforeGst: 600_000, sellerPan: pan, createdAt: new Date("2026-06-01T06:00:00.000Z") },
    });
    trackCreated("transaction", earlier.id);
    const transaction = await prisma.transaction.update({ where: { id: base.id }, data: { createdAt: paidAt } });
    const fields = await transactionPayoutFields(prisma, { reservation: ended, transaction, legacyGstOwner: () => "STUDIO" });
    await prisma.transaction.update({ where: { id: base.id }, data: fields });

    const rows = async (month: string, title: string) => (await financeRegisterSections(month, gstin)).find((section) => section.title.startsWith(title))?.rows;
    expect((await rows("2026-10", "TCS"))?.map((row) => row.slice(-2))).toEqual([[2400, 12]]);
    expect(await rows("2026-11", "TCS")).toEqual([]);
    expect(await rows("2026-10", "TDS")).toEqual([]);
    expect((await rows("2026-11", "TDS"))?.map((row) => [row[0], ...row.slice(2)])).toEqual([[pan, 2400, 600_000, 602.4, 0]]);
  });
});

describe("manual credit notes", () => {
  it("lets finance staff issue credit notes but not manage bookings", () => {
    expect(can(UserRole.FINANCE, "creditNotes.create")).toBe(true);
    expect(can(UserRole.FINANCE, "bookings.manage")).toBe(false);
    expect(rolesWith("creditNotes.create")).toEqual([UserRole.ADMIN, UserRole.FINANCE]);
  });

  it("issues in the invoice's seller and tax split, caps at the invoice and audits it", async () => {
    const { user: finance } = await createStaffUserFixture("FINANCE", `credit-${Date.now()}`);
    const { invoice } = await invoicedBooking("cap");

    const preview = await previewManualCreditNote(input(invoice.id));
    expect(preview).toMatchObject({ taxableValue: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, remainingAfter: 1652, financial: false, businessCustomer: false });

    const [note] = await issue(invoice.id, finance.id);
    expect(note).toMatchObject({
      documentType: "CREDIT_NOTE",
      linkedInvoiceId: invoice.id,
      sellerGstin: STUDIO_GSTIN,
      placeOfSupplyStateCode: "29",
      totalAmount: 1180,
      taxableValue: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      financialCreditNote: false,
      pendingRecipientReversal: false,
    });
    expect(await prisma.auditLog.findFirst({ where: { action: "CREDIT_NOTE_ISSUED_MANUALLY", resourceId: note.id } })).toMatchObject({ userId: finance.id, resource: "Invoice" });
    expect(refundCalls).not.toHaveBeenCalled();
    expect(note).toMatchObject({ status: "STORED", emailSentAt: null });
    await prisma.invoice.updateMany({ where: { id: note.id }, data: { updatedAt: new Date(Date.now() - 60 * 60 * 1000) } });
    expect((await InvoiceService.retryPendingInvoiceEmails()).map((result) => result.invoiceId)).not.toContain(note.id);

    await expect(previewManualCreditNote(input(invoice.id, { taxableAmount: 1500 }))).rejects.toThrow(/left to credit/);
    await expect(issue(invoice.id, finance.id, { taxableAmount: 1500 })).rejects.toThrow(/left to credit/);
  });

  it("issues a financial credit note without GST after the invoice's deadline", async () => {
    const { user: admin } = await createStaffUserFixture("ADMIN", `late-${Date.now()}`);
    const { invoice } = await invoicedBooking("late");
    await prisma.invoice.update({ where: { id: invoice.id }, data: { issuedAt: new Date("2024-06-01T06:00:00.000Z") } });

    expect(await previewManualCreditNote(input(invoice.id))).toMatchObject({ financial: true, total: 1000, cgst: 0, sgst: 0 });
    const [note] = await issue(invoice.id, admin.id);
    expect(note).toMatchObject({ financialCreditNote: true, totalAmount: 1000, gstAmount: 0 });
  });

  it("flags a business customer's credit note as waiting for its input-credit reversal", async () => {
    const { user: admin } = await createStaffUserFixture("ADMIN", `b2b-${Date.now()}`);
    const { invoice } = await invoicedBooking("b2b", { businessGstin: validGstin("29", "AAACB1234C") });
    expect(await previewManualCreditNote(input(invoice.id, { taxableAmount: 500 }))).toMatchObject({ businessCustomer: true });
    const [note] = await issue(invoice.id, admin.id, { taxableAmount: 500 });
    expect(note).toMatchObject({ pendingRecipientReversal: true, totalAmount: 590 });

    const recordedAt = new Date();
    const reversedAt = new Date(recordedAt.getTime() - 60_000);
    await expect(InvoiceService.recordRecipientReversal(note.id, new Date(recordedAt.getTime() + 86_400_000), recordedAt)).rejects.toThrow(/future/);
    expect(await InvoiceService.recordRecipientReversal(note.id, reversedAt, recordedAt)).toMatchObject({
      pendingRecipientReversal: true,
      recipientReversedAt: reversedAt,
      reversalRecordedAt: recordedAt,
    });
    await expect(InvoiceService.recordRecipientReversal(note.id, reversedAt)).rejects.toThrow(/already recorded/);
    await expect(InvoiceService.recordRecipientReversal(invoice.id, reversedAt)).rejects.toThrow(/Credit note not found/);
  });

  it("refunds through the refund flow when asked, with the credit note against the chosen invoice", async () => {
    const { user: finance } = await createStaffUserFixture("FINANCE", `refund-${Date.now()}`);
    const { base, invoice } = await invoicedBooking("refund");
    const [note] = await issue(invoice.id, finance.id, { taxableAmount: 200, refund: true });
    expect(note).toMatchObject({ linkedInvoiceId: invoice.id, totalAmount: 236 });
    expect(refundCalls).toHaveBeenCalledWith(expect.objectContaining({ refund_amount: 236 }));
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 236 });
  });

  it("refunds an offline-paid invoice only with how the money was returned, recorded without Cashfree", async () => {
    const { user: finance } = await createStaffUserFixture("FINANCE", `offline-${Date.now()}`);
    const { base, invoice, reservation } = await invoicedBooking("offline", { offline: true });
    const targets = await creditNoteTargets(reservation.bookingId);
    expect(targets.invoices.find((target) => target.invoiceId === invoice.id)).toMatchObject({ manualRefund: true, refundable: 2832 });

    await expect(issue(invoice.id, finance.id, { taxableAmount: 200, refund: true })).rejects.toThrow(/paid offline/);
    const [note] = await issue(invoice.id, finance.id, { taxableAmount: 200, refund: true, manualRefundMode: "Bank transfer", manualRefundReference: "UTR 123" });
    expect(note).toMatchObject({ linkedInvoiceId: invoice.id, totalAmount: 236 });
    expect(refundCalls).not.toHaveBeenCalled();
    expect(await prisma.transaction.findUniqueOrThrow({ where: { id: base.id } })).toMatchObject({ refundedAmount: 236 });
    expect(await prisma.auditLog.findFirst({ where: { action: "CREDIT_NOTE_ISSUED_MANUALLY", resourceId: note.id } })).toMatchObject({
      metadata: expect.objectContaining({ manualRefundMode: "Bank transfer", manualRefundReference: "UTR 123" }),
    });
  });
});
