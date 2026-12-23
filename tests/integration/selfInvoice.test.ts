import crypto from "node:crypto";

import { formatInTimeZone } from "date-fns-tz";
import { afterAll, describe, expect, it } from "vitest";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { financeRegisterSections } from "@/lib/admin/financeRegister";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { PayoutService } from "@/lib/payout/service";
import { CancellationService } from "@/lib/reservation/cancellation";
import { ReservationService } from "@/lib/reservation/service";

import { prisma } from "../support/db";
import { validGstin } from "../support/gstin";
import { trackCreated } from "../support/run-state";
import { deleteStudioBookingRecords, monthEnd, october, studioBooking, thisMonth } from "../support/studioBooking";

afterAll(deleteStudioBookingRecords);

const monthKey = (date: Date) => formatInTimeZone(date, "Asia/Kolkata", "yyyy-MM");

/** A completed booking whose customer invoice was issued in October. */
async function invoicedInOctober(name: string, params: { gstin?: string | null; propertyStateCode: string }) {
  const booked = await studioBooking(name, { startsInHours: -5, status: "COMPLETED", ...params });
  await InvoiceService.issueBookingEndInvoices(booked.reservation.id);
  const customerInvoice = await prisma.invoice.findFirstOrThrow({ where: { reservationId: booked.reservation.id, documentType: { in: ["CUSTOMER_STUDIO_TAX_INVOICE", "CUSTOMER_ARKANET_TAX_INVOICE"] } } });
  await prisma.invoice.update({ where: { id: customerInvoice.id }, data: { issuedAt: new Date("2026-10-15T06:30:00.000Z") } });
  return { ...booked, customerInvoice };
}

const payoutVouchers = (transactionId: string) => prisma.paymentVoucher.findMany({ where: { transactionId, voucherType: "PAYMENT_VOUCHER" } });

const reverseChargeRows = async (month: string) => (await financeRegisterSections(month)).find((section) => section.title.startsWith("Reverse charge"))!.rows;

const taxableIn = (rows: unknown[][], state: string) => Number(rows.find((row) => row[0] === state)?.[2] ?? 0);

describe("studios without GST", () => {
  it("are self-invoiced once a month under reverse charge, with a credit note when a later refund lowers their share", async () => {
    const { owner, customer, reservation, base } = await invoicedInOctober("self", { gstin: null, propertyStateCode: "09" });

    const [selfInvoice, ...rest] = await monthEnd(owner.id, october);
    expect(rest).toEqual([]);
    expect(selfInvoice).toMatchObject({
      documentType: "OWNER_MONTHLY_SELF_INVOICE",
      issuerType: "ARKANET",
      sellerGstin: null,
      recipientGstin: ARKANET_VENTURES_GST.gstin,
      placeOfSupplyStateCode: "09",
      reverseCharge: true,
      amount: 2112,
      cgstAmount: 190.08,
      sgstAmount: 190.08,
      igstAmount: 0,
      totalAmount: 2112,
      ownerLines: [{ transactionId: base.id, reservationId: reservation.id, amount: 2112 }],
    });
    expect(selfInvoice.invoiceNumber).toMatch(/^RCCC-\d{4}-\d{3,}$/);
    expect(selfInvoice.issuedAt).toEqual(october.periodEnd);
    expect((await monthEnd(owner.id, october)).map((document) => document.id)).toEqual([selfInvoice.id]);

    await CancellationService.refund({ reservationId: reservation.id, amount: 1416, reason: "Air conditioning failed", actorId: customer.id, idempotencyKey: crypto.randomUUID() });
    const [credit, ...others] = await monthEnd(owner.id, thisMonth());
    expect(others).toEqual([]);
    expect(credit).toMatchObject({ documentType: "CREDIT_NOTE", linkedInvoiceId: selfInvoice.id, reverseCharge: true, amount: 1056, cgstAmount: 95.04, totalAmount: 1056, pendingRecipientReversal: false, payoutCreditDue: null });
  });

  it("get a payment voucher with each payout, which their customer never sees", async () => {
    const { owner, customer, reservation, base } = await invoicedInOctober("voucher", { gstin: null, propertyStateCode: "09" });
    const before = taxableIn(await reverseChargeRows(monthKey(new Date())), "Uttar Pradesh (09)");

    const paid = await PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id, reference: "UTR-PV" });
    expect(paid.netPayout).toBe(2109.89);
    const [voucher, ...rest] = await payoutVouchers(base.id);
    expect(rest).toEqual([]);
    expect(voucher).toMatchObject({ userId: owner.id, amount: 2112, taxableValue: 2112, cgstAmount: 190.08, sgstAmount: 190.08, reverseCharge: true, sellerGstin: null, placeOfSupplyStateCode: "09" });
    expect(voucher.voucherNumber).toMatch(/^PVCC-\d{4}-\d{3,}$/);
    expect(voucher.storedAt).toBeInstanceOf(Date);

    expect(taxableIn(await reverseChargeRows(monthKey(new Date())), "Uttar Pradesh (09)")).toBe(before + 2112);
    const [mine] = await ReservationService.getReservations({ userId: customer.id });
    expect(mine.id).toBe(reservation.id);
    expect(mine.documents?.map((document) => document.label)).toEqual(["Receipt voucher", "Customer invoice"]);
  });

  it("get the voucher from the retry job when the payout could not issue it", async () => {
    const { owner, base } = await invoicedInOctober("voucher-retry", { gstin: null, propertyStateCode: "09" });
    await PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id });
    await prisma.paymentVoucher.deleteMany({ where: { transactionId: base.id, voucherType: "PAYMENT_VOUCHER" } });
    await prisma.paymentVoucherIdempotencyLock.deleteMany({ where: { idempotencyKey: `PAYMENT_VOUCHER:${base.id}` } });

    expect(await PaymentVoucherService.issueMissingPayoutVouchers()).toContainEqual({ transactionId: base.id, ok: true });
    expect(await payoutVouchers(base.id)).toHaveLength(1);
    expect(await PaymentVoucherService.issueMissingPayoutVouchers()).toEqual([]);
  });

  it("in a state where ContCave has no GSTIN get neither document, and Finance sees the tax to settle", async () => {
    const { owner, base } = await invoicedInOctober("held", { gstin: null, propertyStateCode: "07" });
    const month = monthKey(new Date());
    const before = taxableIn(await reverseChargeRows(month), "Delhi (07)");
    const results = await InvoiceService.processMonthlyOwnerInvoices({ ...october, sendEmails: false, ownerIds: [owner.id] });
    expect(results).toEqual([expect.objectContaining({ ownerId: owner.id, status: "HELD", documentType: "OWNER_MONTHLY_SELF_INVOICE" })]);
    expect(await monthEnd(owner.id, october)).toEqual([]);

    await PayoutService.markPaidManually({ transactionId: base.id, adminId: owner.id });
    expect(await payoutVouchers(base.id)).toEqual([]);
    const row = (await reverseChargeRows(month)).find(([state]) => state === "Delhi (07)")!;
    expect(row[1]).toBe("");
    expect(row[2]).toBe(before + 2112);
  });
});

describe("a GST studio whose GSTIN is from another state", () => {
  it("invoices the customer with IGST at the studio's state, and is billed commission in its GSTIN's state", async () => {
    const gstin = validGstin("06", "ABCCA1234F");
    const { owner, customerInvoice } = await invoicedInOctober("igst", { gstin, propertyStateCode: "07" });
    expect(customerInvoice).toMatchObject({ documentType: "CUSTOMER_STUDIO_TAX_INVOICE", sellerGstin: gstin, placeOfSupplyStateCode: "07", taxableValue: 2400, igstAmount: 432, cgstAmount: 0, sgstAmount: 0 });
    const [commission] = await monthEnd(owner.id, october);
    trackCreated("invoice", commission.id);
    expect(commission).toMatchObject({ documentType: "OWNER_MONTHLY_COMMISSION_INVOICE", recipientGstin: gstin, placeOfSupplyStateCode: "06", amount: 288 });
  });
});
