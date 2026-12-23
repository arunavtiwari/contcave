import crypto from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { InvoiceService } from "@/lib/invoice/service";
import { addCommissionCredits, releaseCommissionCredits } from "@/lib/payout/commissionCredits";
import { recordStudioRecovery } from "@/lib/payout/recovery";
import { PayoutService } from "@/lib/payout/service";
import { CancellationService } from "@/lib/reservation/cancellation";

import { prisma } from "../support/db";
import { trackCreated } from "../support/run-state";
import { deleteStudioBookingRecords, monthEnd, october, STUDIO_GSTIN, studioBooking, thisMonth } from "../support/studioBooking";

afterAll(deleteStudioBookingRecords);

describe("V2 monthly commission documents", () => {
  it("a cancellation fee is billed at 20% in the month its cancellation invoice is issued, once per owner and month", async () => {
    const { owner, customer, reservation, base } = await studioBooking("cxl-fee", { startsInHours: 48, status: "CONFIRMED" });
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
      ownerLines: [{ transactionId: base.id, reservationId: reservation.id, amount: 480 }],
    });
    expect(first[0].issuedAt?.toISOString()).toBe(period.periodEnd.toISOString());
    expect(first[0].invoiceNumber).toMatch(/^CC-\d{4}-\d{3,}$/);
    expect(await monthEnd(owner.id, october)).toEqual([]);
  });

  it("a credit note after the month's commission invoice gives the owner a commission credit note the next month", async () => {
    const { owner, customer, reservation, base } = await studioBooking("cn-after", { startsInHours: -5, status: "COMPLETED" });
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
      ownerLines: [{ transactionId: base.id, amount: 144 }],
      payoutCreditDue: 0,
    });
    expect(next[0].invoiceNumber).toMatch(/^CNCC-\d{4}-\d{3,}$/);
    expect(await monthEnd(owner.id, thisMonth())).toHaveLength(1);
  });

  it("a credit note without a refund after the payout gives a commission credit note and a credit on the next payout", async () => {
    const { owner, reservation, base } = await studioBooking("cn-no-refund", { startsInHours: -5, status: "COMPLETED" });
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
    const { owner, reservation, base } = await studioBooking("manual-recovery", { startsInHours: -5, status: "COMPLETED" });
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
