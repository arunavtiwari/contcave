import crypto from "node:crypto";

import type { AdditionalChargeStatus } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";

import { cfCreateRefund, cfFetchRefund } from "@/lib/cashfree/cashfree";
import { generateInvoicePDFBlob } from "@/lib/invoice/pdfBlob";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { finishUnbookedRefunds, refundUnbookedPayment } from "@/lib/refund/unbooked";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { validGstin } from "../support/gstin";
import { trackCreated } from "../support/run-state";

vi.mock("@/lib/invoice/pdfBlob", { spy: true });

const createdChargeIds: string[] = [];

afterAll(async () => {
  await prisma.additionalCharge.deleteMany({ where: { id: { in: createdChargeIds } } });
});

function financialYearCode(date = new Date()) {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" })
    .format(date)
    .split("-")
    .map(Number);
  const start = month >= 4 ? year : year - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}

type InvoiceFixture = Awaited<ReturnType<typeof createInvoiceFixture>>;

async function addChargePayment(fixture: InvoiceFixture, params: {
  amount: number;
  gstOwnedBy: "STUDIO" | "ARKANET";
  chargeStatus?: AdditionalChargeStatus;
}) {
  const charge = await prisma.additionalCharge.create({
    data: {
      reservationId: fixture.reservation.id,
      type: "SERVICE",
      items: [{ name: "QA extra", qty: 1, unitPrice: params.amount }],
      totalAmount: params.amount,
      status: params.chargeStatus ?? "PAID",
      paidAt: new Date(),
    },
  });
  createdChargeIds.push(charge.id);
  const suffix = crypto.randomUUID();
  const transaction = await prisma.transaction.create({
    data: {
      userId: fixture.customer.id,
      listingId: fixture.listing.id,
      reservationId: fixture.reservation.id,
      bookingId: fixture.reservation.bookingId,
      additionalChargeId: charge.id,
      purpose: "ADDITIONAL_CHARGE",
      amount: params.amount,
      currency: "INR",
      status: "SUCCESS",
      description: "QA additional charge",
      paymentMethod: "Cashfree",
      cfTxnRef: `qa_charge_txn_${suffix}`,
      cfOrderId: `qa_charge_order_${suffix}`,
      gstOwnedBy: params.gstOwnedBy,
      baseAmountBeforeGst: params.amount / 1.18,
      metadata: { type: "SERVICE" },
    },
  });
  trackCreated("transaction", transaction.id);
  return transaction;
}

async function customerInvoicesFor(reservationId: string) {
  const invoices = await prisma.invoice.findMany({
    where: { reservationId, documentType: { in: ["CUSTOMER_STUDIO_TAX_INVOICE", "CUSTOMER_ARKANET_TAX_INVOICE"] } },
    orderBy: { createdAt: "asc" },
  });
  invoices.forEach((invoice) => trackCreated("invoice", invoice.id));
  return invoices;
}

function ymd(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

async function createInvoiceFixture(params: {
  suffix: string;
  ownerHasGst: boolean;
  bookingDate?: Date;
  attachBilling?: boolean;
  ownerId?: string;
}) {
  const owner = await prisma.user.create({
    data: {
      ...(params.ownerId ? { id: params.ownerId } : {}),
      name: `QA invoice owner ${params.suffix}`,
      email: qaEmail("owner", `invoice-owner-${params.suffix}`),
      phone: qaPhone("owner"),
      role: "OWNER",
      is_verified: true,
      bank_verified: true,
      phone_verified: true,
      email_verified: true,
      verification_stage: 3,
    },
  });
  trackCreated("user", owner.id);

  const customer = await prisma.user.create({
    data: {
      name: `QA invoice customer ${params.suffix}`,
      email: qaEmail("customer", `invoice-customer-${params.suffix}`),
      phone: qaPhone("customer"),
      role: "CUSTOMER",
    },
  });
  trackCreated("user", customer.id);

  const billing = await prisma.billingDetails.create({
    data: {
      userId: customer.id,
      companyName: `QA Customer Pvt Ltd ${params.suffix}`,
      gstin: validGstin("29", "ABCDE1234F"),
      billingAddress: "QA Billing Address, Bengaluru, Karnataka",
      isDefault: true,
    },
  });
  trackCreated("billingDetails", billing.id);

  if (params.ownerHasGst) {
    const paymentDetails = await prisma.paymentDetails.create({
      data: {
        userId: owner.id,
        accountHolderName: "QA Owner",
        bankName: "QA Bank",
        accountNumber: "1234567890",
        ifscCode: "HDFC0001234",
        companyName: `QA GST Studio LLP ${params.suffix}`,
        gstin: validGstin("29", "ABCDE1234F"),
        cashfreeVendorId: `qa_invoice_vendor_${params.suffix}`,
      },
    });
    trackCreated("paymentDetails", paymentDetails.id);
  }

  const listing = await prisma.listing.create({
    data: {
      slug: `qa-invoice-studio-${params.suffix}`.toLowerCase(),
      title: `QA Invoice Studio ${params.suffix}`,
      description: "<p>QA invoice test studio</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"],
      category: "Indoor Studio",
      locationValue: "Delhi",
      actualLocation: { display_name: "New Delhi, Delhi", state: "Delhi" },
      propertyStateCode: "07",
      price: 1000,
      userId: owner.id,
      amenities: [],
      otherAmenities: [],
      addons: [],
      operationalDays: { start: "Mon", end: "Sun" },
      operationalHours: { start: "9:00 AM", end: "9:00 PM" },
      minimumBookingHours: 1,
      maximumPax: 10,
      instantBooking: true,
      type: ["Photography"],
      terms: true,
      status: "VERIFIED",
      active: true,
      hasSets: false,
      setsHaveSamePrice: false,
    },
  });
  trackCreated("listing", listing.id);

  const startDate = params.bookingDate || new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const reservation = await prisma.reservation.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      billingDetailId: params.attachBilling === false ? undefined : billing.id,
      bookingId: `BKG-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      startDate,
      startTime: "11:00 AM",
      endTime: "1:00 PM",
      totalPrice: 1180,
      totalPriceInt: 1180,
      status: "COMPLETED",
      completedAt: new Date(),
    },
  });
  trackCreated("reservation", reservation.id);

  const transaction = await prisma.transaction.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      reservationId: reservation.id,
      bookingId: reservation.bookingId,
      amount: 1180,
      currency: "INR",
      status: "SUCCESS",
      description: "QA invoice payment",
      paymentMethod: "Cashfree",
      cfTxnRef: `qa_invoice_txn_${params.suffix}`,
      cfOrderId: `qa_invoice_order_${params.suffix}`,
      gstOwnedBy: params.ownerHasGst ? "STUDIO" : "ARKANET",
      baseAmountBeforeGst: 1000,
      payoutAmountToOwner: params.ownerHasGst ? 1060 : 880,
      payoutPercentToOwner: params.ownerHasGst ? 89.83 : 74.58,
      metadata: {
        startDate: ymd(startDate),
        startTime: "11:00 AM",
        endTime: "1:00 PM",
        selectedAddons: [],
        instantBooking: true,
        setIds: [],
      },
    },
  });
  trackCreated("transaction", transaction.id);

  return { owner, customer, billing, listing, reservation, transaction };
}

describe("enterprise invoice service", () => {
  it("concurrent booking-end and payment invoicing store one invoice per payment", async () => {
    const fixture = await createInvoiceFixture({
      suffix: `cust-${Date.now()}`,
      ownerHasGst: true,
    });

    const [first, second, ensured] = await Promise.all([
      InvoiceService.issueBookingEndInvoices(fixture.reservation.id),
      InvoiceService.issueBookingEndInvoices(fixture.reservation.id),
      InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id),
    ]);
    const invoices = await customerInvoicesFor(fixture.reservation.id);

    expect([...first, ...second].every((result) => result.ok)).toBe(true);
    expect(invoices).toHaveLength(1);
    const [invoice] = invoices;
    expect(ensured.invoice.id).toBe(invoice.id);
    expect(invoice.transactionIds).toEqual([fixture.transaction.id]);
    expect(invoice.documentType).toBe("CUSTOMER_STUDIO_TAX_INVOICE");
    expect(invoice.invoiceNumber).toMatch(new RegExp(`^ST[0-9A-Z]{4}-${financialYearCode()}-\\d{3,}$`));
    expect(invoice.igstAmount).toBe(180);
    expect(invoice.cgstAmount).toBe(0);
    expect(invoice.sgstAmount).toBe(0);
    expect(invoice.invoiceUrl).toMatch(new RegExp(`^r2-private://users/${fixture.customer.id}/billing/invoices/`));

    expect(await prisma.invoiceIdempotencyLock.count({
      where: { idempotencyKey: `customer:final:${fixture.reservation.id}` },
    })).toBe(1);
    expect(await prisma.invoiceIdempotencyLock.count({
      where: { idempotencyKey: `customer:${fixture.reservation.id}` },
    })).toBe(0);
  });

  it("the customer invoice issuer comes from the GST status recorded on the payment", async () => {
    const fixture = await createInvoiceFixture({ suffix: `recorded-gst-${Date.now()}`, ownerHasGst: true });
    await prisma.transaction.update({ where: { id: fixture.transaction.id }, data: { gstOwnedBy: "ARKANET" } });

    const results = await InvoiceService.issueBookingEndInvoices(fixture.reservation.id);
    const invoices = await customerInvoicesFor(fixture.reservation.id);

    expect(results).toEqual([{ invoiceId: invoices[0].id, ok: true }]);
    expect(invoices[0].documentType).toBe("CUSTOMER_ARKANET_TAX_INVOICE");
    expect(invoices[0].issuerType).toBe("ARKANET");
  });

  it("a combined invoice is refused when its payments were recorded under different GST status", async () => {
    const fixture = await createInvoiceFixture({ suffix: `mixed-gst-${Date.now()}`, ownerHasGst: true });
    await addChargePayment(fixture, { amount: 590, gstOwnedBy: "ARKANET" });

    const results = await InvoiceService.issueBookingEndInvoices(fixture.reservation.id);

    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(false);
    expect(results[0].error).toMatch(/different GST status/);
    expect(await customerInvoicesFor(fixture.reservation.id)).toHaveLength(0);
  });

  it("a charge paid after a failed booking-end attempt joins the final invoice, and a later charge gets its own", async () => {
    const fixture = await createInvoiceFixture({ suffix: `late-charge-${Date.now()}`, ownerHasGst: false });
    await prisma.listing.update({ where: { id: fixture.listing.id }, data: { propertyStateCode: null } });
    expect((await InvoiceService.issueBookingEndInvoices(fixture.reservation.id))[0].ok).toBe(false);
    await prisma.listing.update({ where: { id: fixture.listing.id }, data: { propertyStateCode: "07" } });

    const charge = await addChargePayment(fixture, { amount: 590, gstOwnedBy: "ARKANET" });
    const sent = await InvoiceService.sendCustomerInvoice(charge.id);
    const [final] = await customerInvoicesFor(fixture.reservation.id);
    expect(sent.id).toBe(final.id);
    expect(final.transactionIds).toEqual([fixture.transaction.id, charge.id]);
    expect(final.totalAmount).toBe(1770);

    const laterCharge = await addChargePayment(fixture, { amount: 118, gstOwnedBy: "ARKANET" });
    await InvoiceService.sendCustomerInvoice(laterCharge.id);
    expect(await InvoiceService.issueMissingBookingEndInvoices(1, fixture.reservation.id)).toEqual([]);

    const invoices = await customerInvoicesFor(fixture.reservation.id);
    expect(invoices).toHaveLength(2);
    expect(invoices[1].transactionId).toBe(laterCharge.id);
    expect(invoices[1].transactionIds).toEqual([]);
    expect(invoices[1].totalAmount).toBe(118);
  });

  it("two studios whose ids end the same still get their own invoice series", async () => {
    const sharedEnding = crypto.randomBytes(2).toString("hex");
    const ownerIdEndingWith = () => `${crypto.randomBytes(10).toString("hex")}${sharedEnding}`;
    const first = await createInvoiceFixture({ suffix: `series-a-${Date.now()}`, ownerHasGst: true, ownerId: ownerIdEndingWith() });
    const second = await createInvoiceFixture({ suffix: `series-b-${Date.now()}`, ownerHasGst: true, ownerId: ownerIdEndingWith() });

    const firstInvoice = await InvoiceService.ensureCustomerInvoiceForTransaction(first.transaction.id);
    const secondInvoice = await InvoiceService.ensureCustomerInvoiceForTransaction(second.transaction.id);
    trackCreated("invoice", firstInvoice.invoice.id);
    trackCreated("invoice", secondInvoice.invoice.id);

    const firstOfSeries = new RegExp(`^ST[0-9A-Z]{4}-${financialYearCode()}-001$`);
    expect(firstInvoice.invoice.invoiceNumber).toMatch(firstOfSeries);
    expect(secondInvoice.invoice.invoiceNumber).toMatch(firstOfSeries);
    expect(secondInvoice.invoice.invoiceNumber).not.toBe(firstInvoice.invoice.invoiceNumber);
    expect(secondInvoice.invoice.invoiceNumber.length).toBeLessThanOrEqual(16);
    await prisma.invoiceSeriesCode.deleteMany({ where: { ownerId: { in: [first.owner.id, second.owner.id] } } });
  });

  it("a payment refunded before any booking existed gets a receipt and a linked refund voucher", async () => {
    const fixture = await createInvoiceFixture({ suffix: `slot-conflict-${Date.now()}`, ownerHasGst: true });
    const conflicted = await prisma.transaction.create({
      data: {
        userId: fixture.customer.id,
        listingId: fixture.listing.id,
        amount: 1180,
        status: "REFUNDED",
        description: "Refunded: slot was reserved by another booking",
        paymentMethod: "Cashfree",
        cfTxnRef: `qa_conflict_${Date.now()}`,
        cfOrderId: `qa_conflict_order_${Date.now()}`,
        metadata: { startDate: "2026-12-20", startTime: "11:00 AM", endTime: "1:00 PM" },
      },
    });
    trackCreated("transaction", conflicted.id);

    const receipt = await PaymentVoucherService.ensureReceiptVoucherForTransaction(conflicted.id);
    const refund = await PaymentVoucherService.ensureRefundVoucherForTransaction(conflicted.id, "Refunded: slot was reserved by another booking");

    expect(receipt.voucher.voucherType).toBe("RECEIPT_VOUCHER");
    expect(receipt.voucher.reservationId).toBeNull();
    expect(receipt.voucher.sellerGstin).toBe(validGstin("29", "ABCDE1234F"));
    expect(refund.voucher.linkedVoucherId).toBe(receipt.voucher.id);
    expect(refund.voucher.amount).toBe(1180);
    expect(refund.voucher.sellerGstin).toBe(receipt.voucher.sellerGstin);
  });

  it("an unbooked payment's refund is confirmed by the sweep: resent when refused, vouchered once it went through", async () => {
    const fixture = await createInvoiceFixture({ suffix: `unbooked-${Date.now()}`, ownerHasGst: true });
    const payment = await prisma.transaction.create({
      data: {
        userId: fixture.customer.id, listingId: fixture.listing.id, amount: 1180, status: "SUCCESS", paymentMethod: "Cashfree",
        cfTxnRef: `qa_unbooked_${Date.now()}`, cfOrderId: `qa_unbooked_order_${Date.now()}`,
        metadata: { startDate: "2026-12-20", startTime: "11:00 AM", endTime: "1:00 PM" },
      },
    });
    trackCreated("transaction", payment.id);
    const [create, status] = [vi.mocked(cfCreateRefund), vi.mocked(cfFetchRefund)];
    const stored = () => prisma.transaction.findUniqueOrThrow({ where: { id: payment.id }, include: { paymentVouchers: { where: { voucherType: "REFUND_VOUCHER" } } } });

    create.mockResolvedValueOnce("PENDING");
    expect(await refundUnbookedPayment(payment)).toEqual({ confirmed: false });
    expect(await refundUnbookedPayment(payment)).toBeNull();
    expect(await stored()).toMatchObject({ status: "REFUNDED", pendingRefundId: `rf_auto_${payment.id}`, paymentVouchers: [] });

    status.mockResolvedValueOnce("FAILED");
    create.mockResolvedValueOnce("PENDING");
    expect(await finishUnbookedRefunds()).toContainEqual({ id: payment.id, status: "skipped" });
    expect(await stored()).toMatchObject({ pendingRefundId: `rf_auto_${payment.id}r1`, paymentVouchers: [] });

    expect(await finishUnbookedRefunds()).toContainEqual({ id: payment.id, status: "finished" });
    expect(await stored()).toMatchObject({ pendingRefundId: null, paymentVouchers: [{ amount: 1180 }] });
  });

  it("an invoice printed again after a refund shows what it was issued with", async () => {
    const fixture = await createInvoiceFixture({ suffix: `reprint-${Date.now()}`, ownerHasGst: true });
    const { invoice } = await InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id);
    trackCreated("invoice", invoice.id);
    const issuedAt = new Date("2026-11-03T06:00:00.000Z");
    await prisma.invoice.update({ where: { id: invoice.id }, data: { invoiceUrl: "", storedAt: null, issuedAt } });
    await prisma.transaction.update({ where: { id: fixture.transaction.id }, data: { refundedAmount: 100 } });
    const printed = vi.mocked(generateInvoicePDFBlob);
    await InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id);
    expect(printed.mock.calls.at(-1)?.[0]).toMatchObject({ invoiceNumber: invoice.invoiceNumber, invoiceDate: issuedAt, totalAmount: invoice.totalAmount, amount: invoice.amount, gstAmount: invoice.gstAmount, lineItems: invoice.lineItems });
  });

  it("a refund voucher for an unbooked payment whose receipt was issued on the legacy flow stays legacy", async () => {
    const fixture = await createInvoiceFixture({ suffix: `slot-conflict-legacy-${Date.now()}`, ownerHasGst: true });
    const conflicted = await prisma.transaction.create({
      data: {
        userId: fixture.customer.id,
        listingId: fixture.listing.id,
        amount: 1180,
        status: "REFUNDED",
        description: "Refunded: slot was reserved by another booking",
        paymentMethod: "Cashfree",
        cfTxnRef: `qa_conflict_legacy_${Date.now()}`,
        cfOrderId: `qa_conflict_legacy_order_${Date.now()}`,
        metadata: { startDate: "2026-12-20", startTime: "11:00 AM", endTime: "1:00 PM" },
      },
    });
    trackCreated("transaction", conflicted.id);

    const receipt = await PaymentVoucherService.ensureReceiptVoucherForTransaction(conflicted.id);
    const v2Fields = ["sellerGstin", "sellerLegalName", "sellerStateCode", "placeOfSupplyStateCode", "reverseCharge", "taxableValue", "gstAmount", "cgstRate", "cgstAmount", "sgstRate", "sgstAmount", "igstRate", "igstAmount"] as const;
    await prisma.paymentVoucher.update({
      where: { id: receipt.voucher.id },
      data: Object.fromEntries(v2Fields.map((field) => [field, { unset: true }])),
    });
    const refund = await PaymentVoucherService.ensureRefundVoucherForTransaction(conflicted.id, "Refunded: slot was reserved by another booking");

    expect(refund.voucher.linkedVoucherId).toBe(receipt.voucher.id);
    expect(refund.voucher.amount).toBe(1180);
    expect(refund.voucher.sellerGstin ?? null).toBeNull();
  });

  it("non-GST customer invoice is issued by ContCave in CC series", async () => {
    const fixture = await createInvoiceFixture({
      suffix: `principal-${Date.now()}`,
      ownerHasGst: false,
    });

    const result = await InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id);
    trackCreated("invoice", result.invoice.id);

    expect(result.invoice.documentType).toBe("CUSTOMER_ARKANET_TAX_INVOICE");
    expect(result.invoice.issuerType).toBe("ARKANET");
    expect(result.invoice.invoiceNumber).toMatch(new RegExp(`^CC-${financialYearCode()}-\\d{3,}$`));
    expect(result.invoice.igstAmount).toBe(180);
    expect(result.invoice.cgstAmount).toBe(0);
    expect(result.invoice.sgstAmount).toBe(0);
  });

  it("retries a failed customer invoice email until it is sent", async () => {
    const fixture = await createInvoiceFixture({
      suffix: `base-retry-${Date.now()}`,
      ownerHasGst: true,
    });
    const ensured = await InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id);
    trackCreated("invoice", ensured.invoice.id);

    expect(ensured.invoice.status).toBe("EMAIL_PENDING");
    await prisma.invoice.update({
      where: { id: ensured.invoice.id },
      data: { status: "EMAIL_FAILED", emailError: "Simulated delivery failure" },
    });

    const results = await InvoiceService.retryPendingInvoiceEmails();
    expect(results.find((result) => result.invoiceId === ensured.invoice.id)?.ok).toBe(true);

    const delivered = await prisma.invoice.findUniqueOrThrow({ where: { id: ensured.invoice.id } });
    expect(delivered.status).toBe("EMAIL_SENT");
    expect(delivered.emailSentAt).toBeInstanceOf(Date);
  });

  it.each(["PENDING_APPROVAL", "CONFIRMED", "CHECKED_IN"] as const)("customer invoice waits for the booking to end (%s)", async (status) => {
    const fixture = await createInvoiceFixture({
      suffix: `open-${status}-${Date.now()}`,
      ownerHasGst: true,
    });
    await prisma.reservation.update({
      where: { id: fixture.reservation.id },
      data: { status },
    });

    await expect(
      InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id)
    ).rejects.toThrow(/once the booking has ended/i);
    expect(await prisma.invoice.count({ where: { transactionId: fixture.transaction.id } })).toBe(0);
  });

  it("the sweep issues and emails the invoice for an ended booking that has none", async () => {
    const fixture = await createInvoiceFixture({
      suffix: `sweep-${Date.now()}`,
      ownerHasGst: false,
    });

    const results = await InvoiceService.issueMissingBookingEndInvoices(1, fixture.reservation.id);
    expect(results).toEqual([{ reservationId: fixture.reservation.id, ok: true }]);

    const invoices = await prisma.invoice.findMany({ where: { transactionId: fixture.transaction.id } });
    invoices.forEach((invoice) => trackCreated("invoice", invoice.id));
    expect(invoices).toHaveLength(1);
    expect(invoices[0].status).toBe("EMAIL_SENT");

    expect(await InvoiceService.issueMissingBookingEndInvoices(1, fixture.reservation.id)).toEqual([]);
  });

  it("invoice does not use a default GST profile that was not selected at checkout", async () => {
    const fixture = await createInvoiceFixture({
      suffix: `personal-${Date.now()}`,
      ownerHasGst: false,
      attachBilling: false,
    });

    const result = await InvoiceService.ensureCustomerInvoiceForTransaction(fixture.transaction.id);
    trackCreated("invoice", result.invoice.id);
    expect(result.invoice.billingId).toBeNull();
  });

  it("monthly owner invoice reruns reuse the same invoice and month-end issued date", async () => {
    const monthEnd = new Date("2026-07-31T18:20:00.000Z");
    const monthStart = new Date("2026-06-30T18:30:00.000Z");
    const fixture = await createInvoiceFixture({
      suffix: `month-${Date.now()}`,
      ownerHasGst: true,
      bookingDate: new Date("2026-07-15T05:30:00.000Z"),
    });
    await prisma.reservation.update({
      where: { id: fixture.reservation.id },
      data: {
        status: "COMPLETED",
        checkedInAt: new Date("2026-07-15T05:30:00.000Z"),
        completedAt: new Date("2026-07-15T07:30:00.000Z"),
      },
    });

    const first = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: monthStart,
      periodEnd: monthEnd,
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });
    const second = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: monthStart,
      periodEnd: monthEnd,
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    trackCreated("invoice", first!.invoice.id);
    trackCreated("invoice", second!.invoice.id);

    expect(first!.invoice.id).toBe(second!.invoice.id);
    expect(first!.invoice.documentType).toBe("OWNER_MONTHLY_COMMISSION_INVOICE");
    expect(first!.invoice.invoiceNumber).toMatch(new RegExp(`^CCM-${financialYearCode(monthEnd)}-\\d{3,}$`));
    expect(first!.invoice.igstAmount).toBe(21.6);
    expect(first!.invoice.cgstAmount).toBe(0);
    expect(first!.invoice.sgstAmount).toBe(0);
    expect(first!.invoice.issuedAt?.toISOString()).toBe(monthEnd.toISOString());
    expect(first!.invoice.periodStart?.toISOString()).toBe(monthStart.toISOString());
    expect(first!.invoice.periodEnd?.toISOString()).toBe(monthEnd.toISOString());

    const invoiceCount = await prisma.invoice.count({
      where: {
        userId: fixture.owner.id,
        documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
        periodStart: monthStart,
        periodEnd: monthEnd,
      },
    });
    expect(invoiceCount).toBe(1);
  });

  it("monthly owner document is created once per owner and month, whatever period end a run uses", async () => {
    const monthStart = new Date("2026-05-31T18:30:00.000Z");
    const fixture = await createInvoiceFixture({
      suffix: `month-once-${Date.now()}`,
      ownerHasGst: true,
      bookingDate: new Date("2026-06-10T05:30:00.000Z"),
    });
    await prisma.reservation.update({
      where: { id: fixture.reservation.id },
      data: { checkedInAt: new Date("2026-06-10T05:30:00.000Z"), completedAt: new Date("2026-06-10T07:30:00.000Z") },
    });

    const lastDayRun = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: monthStart,
      periodEnd: new Date("2026-06-30T18:25:00.000Z"),
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });
    const firstDayRun = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: monthStart,
      periodEnd: new Date("2026-06-30T18:29:59.999Z"),
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });
    trackCreated("invoice", lastDayRun!.invoice.id);
    trackCreated("invoice", firstDayRun!.invoice.id);

    expect(firstDayRun!.invoice.id).toBe(lastDayRun!.invoice.id);
    expect(await prisma.invoice.count({
      where: { userId: fixture.owner.id, documentType: "OWNER_MONTHLY_COMMISSION_INVOICE" },
    })).toBe(1);
  });

  it("monthly commission covers a no-show booking that was paid out without a check-in", async () => {
    const monthStart = new Date("2026-08-31T18:30:00.000Z");
    const monthEnd = new Date("2026-09-30T18:20:00.000Z");
    const fixture = await createInvoiceFixture({
      suffix: `month-noshow-${Date.now()}`,
      ownerHasGst: true,
      bookingDate: new Date("2026-09-12T05:30:00.000Z"),
    });
    await prisma.reservation.update({
      where: { id: fixture.reservation.id },
      data: { status: "NO_SHOW", noShowAt: new Date("2026-09-12T06:30:00.000Z") },
    });

    const monthly = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: monthStart,
      periodEnd: monthEnd,
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });

    expect(monthly).not.toBeNull();
    trackCreated("invoice", monthly!.invoice.id);
    expect(monthly!.invoice.amount).toBe(120);
    expect((monthly!.invoice.totals as { bookingCount: number }).bookingCount).toBe(1);
  });

  it("monthly commission leaves out a payment still under review", async () => {
    const bookingDate = new Date("2026-08-12T05:30:00.000Z");
    const fixture = await createInvoiceFixture({ suffix: `month-review-${Date.now()}`, ownerHasGst: true, bookingDate });
    await prisma.reservation.update({
      where: { id: fixture.reservation.id },
      data: { checkedInAt: bookingDate, completedAt: new Date("2026-08-12T07:30:00.000Z") },
    });
    await addChargePayment(fixture, { amount: 5900, gstOwnedBy: "STUDIO", chargeStatus: "PAYMENT_REVIEW_REQUIRED" });

    const result = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: new Date("2026-07-31T18:30:00.000Z"),
      periodEnd: new Date("2026-08-31T18:29:59.999Z"),
      documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    });
    trackCreated("invoice", result!.invoice.id);

    expect(result!.invoice.amount).toBe(120);
    expect((result!.invoice.totals as { bookingCount: number }).bookingCount).toBe(1);
  });

  it("non-GST owner bill of supply is generated without tax invoice commission type", async () => {
    const fixture = await createInvoiceFixture({
      suffix: `nongst-${Date.now()}`,
      ownerHasGst: false,
      bookingDate: new Date("2026-07-20T05:30:00.000Z"),
    });
    await prisma.reservation.update({
      where: { id: fixture.reservation.id },
      data: {
        status: "COMPLETED",
        checkedInAt: new Date("2026-07-20T05:30:00.000Z"),
        completedAt: new Date("2026-07-20T07:30:00.000Z"),
      },
    });

    const periodEnd = new Date("2026-07-31T18:20:00.000Z");
    const statement = await InvoiceService.ensureMonthlyOwnerInvoice({
      ownerId: fixture.owner.id,
      periodStart: new Date("2026-06-30T18:30:00.000Z"),
      periodEnd,
      documentType: "OWNER_MONTHLY_BILL_OF_SUPPLY",
    });

    expect(statement).not.toBeNull();
    trackCreated("invoice", statement!.invoice.id);
    expect(statement!.invoice.documentType).toBe("OWNER_MONTHLY_BILL_OF_SUPPLY");
    expect(statement!.invoice.invoiceNumber).toMatch(new RegExp(`^BOS[0-9A-Z]{4}-${financialYearCode(periodEnd)}-\\d{3,}$`));
    expect(statement!.invoice.gstAmount).toBe(0);
    expect(JSON.stringify(statement!.invoice.lineItems)).not.toMatch(/TDS|194C|194H|Form 16A/i);
  });
});
