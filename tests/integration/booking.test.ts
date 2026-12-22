import { describe, expect, it } from "vitest";

import { CUSTOMER_INVOICE_TYPES } from "@/lib/invoice/documentTypes";
import { PostBookingService } from "@/lib/post-booking/service";
import { ReservationService } from "@/lib/reservation/service";
import { parseReservationTimeForDate } from "@/lib/reservation/time";
import { ReviewReminderService } from "@/lib/review/reminders";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { validGstin } from "../support/gstin";
import { asLegacyBooking } from "../support/legacy";
import { trackCreated } from "../support/run-state";

const PRIVATE_DOCUMENT = /^r2-private:\/\/users\//;

function ymd(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function istDateParts(date: Date) {
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
  };
}

function istDateOnly(date: Date) {
  const parts = istDateParts(date);
  return new Date(`${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}T00:00:00.000Z`);
}

async function createServiceFlowFixture(params: { instantBooking: boolean; suffix: string }) {
  const owner = await prisma.user.create({
    data: {
      name: `QA service owner ${params.suffix}`,
      email: qaEmail("owner", `service-${params.suffix}`),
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
      name: `QA service customer ${params.suffix}`,
      email: qaEmail("customer", `service-${params.suffix}`),
      phone: qaPhone("customer"),
      role: "CUSTOMER",
    },
  });
  trackCreated("user", customer.id);

  const paymentDetails = await prisma.paymentDetails.create({
    data: {
      userId: owner.id,
      accountHolderName: "QA Owner",
      bankName: "QA Bank",
      accountNumber: "1234567890",
      ifscCode: "HDFC0001234",
      companyName: "QA Studio LLP",
      gstin: validGstin("29", "ABCDE1234F"),
      cashfreeVendorId: `qa_vendor_${params.suffix}`,
    },
  });
  trackCreated("paymentDetails", paymentDetails.id);

  const listing = await prisma.listing.create({
    data: {
      slug: `qa-service-flow-${params.suffix}`.toLowerCase(),
      title: `QA Service Studio ${params.suffix}`,
      description: "<p>QA service flow listing</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"],
      category: "Indoor Studio",
      locationValue: "Delhi",
      actualLocation: { display_name: "Delhi", propertyStateCode: "07" },
      propertyStateCode: "07",
      price: 1500,
      userId: owner.id,
      amenities: [],
      otherAmenities: [],
      addons: [],
      operationalDays: { start: "Mon", end: "Sun" },
      operationalHours: { start: "9:00 AM", end: "9:00 PM" },
      minimumBookingHours: 2,
      maximumPax: 10,
      instantBooking: params.instantBooking,
      type: ["Fashion Shoot"],
      terms: true,
      status: "VERIFIED",
      active: true,
      hasSets: false,
      setsHaveSamePrice: false,
    },
  });
  trackCreated("listing", listing.id);

  const startDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const transaction = await prisma.transaction.create({
    data: {
      userId: customer.id,
      listingId: listing.id,
      amount: 1180,
      currency: "INR",
      status: "PENDING",
      description: "QA successful payment",
      paymentMethod: "Cashfree",
      cfTxnRef: `qa_txn_${params.suffix}`,
      cfOrderId: `qa_order_${params.suffix}`,
      metadata: {
        startDate: ymd(startDate),
        startTime: "11:00 AM",
        endTime: "1:00 PM",
        selectedAddons: [],
        instantBooking: params.instantBooking,
        setIds: [],
      },
    },
  });
  trackCreated("transaction", transaction.id);

  return { owner, customer, transaction, vendorId: `qa_vendor_${params.suffix}` };
}

const APPROVAL_FLOW_TIMEOUT_MS = 300_000;

function countCustomerInvoices(reservationId: string) {
  return prisma.invoice.count({ where: { reservationId, documentType: { in: CUSTOMER_INVOICE_TYPES } } });
}

describe("booking service payment and payout state", () => {
  it("instant booking creates a confirmed V2 reservation without scheduling payout before completion", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: true,
      suffix: `instant-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    expect(result?.created).toBe(true);

    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: result!.reservationId },
      include: { Transaction: true },
    });
    trackCreated("reservation", reservation.id);

    const txn = reservation.Transaction[0];
    expect(reservation.status).toBe("CONFIRMED");
    expect(reservation).toMatchObject({ invoiceFlow: "V2", sellerType: "STUDIO", sellerGstin: validGstin("29", "ABCDE1234F"), sellerStateCode: "29" });
    expect(txn.status).toBe("SUCCESS");
    expect(txn.vendorId).toBeNull();
    expect(txn.sellerPan).toBe("ABCDE1234F");
    expect(txn.payoutAmountToOwner).toBe(1032.4);
    expect(txn.payoutPercentToOwner).toBeCloseTo(87.49, 2);
    expect(txn.payoutDueAt).toBeNull();
    expect(txn.payoutDoneAt).toBeNull();

    const [invoiceCount, receiptCount] = await Promise.all([
      prisma.invoice.count({
        where: {
          reservationId: reservation.id,
          documentType: { in: CUSTOMER_INVOICE_TYPES },
        },
      }),
      prisma.paymentVoucher.count({
        where: { reservationId: reservation.id, voucherType: "RECEIPT_VOUCHER" },
      }),
    ]);

    expect(invoiceCount).toBe(0);
    expect(receiptCount).toBe(1);
    const receipt = await prisma.paymentVoucher.findFirst({
      where: { reservationId: reservation.id, voucherType: "RECEIPT_VOUCHER" },
    });
    expect(receipt?.voucherUrl).toMatch(PRIVATE_DOCUMENT);
    expect(receipt?.status).toBe("EMAIL_SENT");
  });

  it("legacy approval booking waits for check-in and completion before scheduling owner payout", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: false,
      suffix: `approval-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    expect(result?.created).toBe(true);
    await asLegacyBooking(result!.reservationId);

    const pendingReservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: result!.reservationId },
      include: { Transaction: true },
    });
    trackCreated("reservation", pendingReservation.id);

    let txn = pendingReservation.Transaction[0];
    expect(pendingReservation.status).toBe("PENDING_APPROVAL");
    expect(txn.status).toBe("SUCCESS");
    expect(txn.vendorId).toBeNull();
    expect(txn.payoutAmountToOwner).toBe(1060);
    expect(txn.payoutDueAt).toBeNull();

    let [pendingInvoiceCount, pendingReceiptCount] = await Promise.all([
      prisma.invoice.count({
        where: {
          reservationId: pendingReservation.id,
          documentType: { in: CUSTOMER_INVOICE_TYPES },
        },
      }),
      prisma.paymentVoucher.count({
        where: { reservationId: pendingReservation.id, voucherType: "RECEIPT_VOUCHER" },
      }),
    ]);

    expect(pendingInvoiceCount).toBe(0);
    expect(pendingReceiptCount).toBe(1);
    const pendingReceipt = await prisma.paymentVoucher.findFirst({
      where: { reservationId: pendingReservation.id, voucherType: "RECEIPT_VOUCHER" },
      orderBy: { createdAt: "desc" },
    });
    expect(pendingReceipt?.voucherUrl).toMatch(PRIVATE_DOCUMENT);
    expect(pendingReceipt?.status).toBe("EMAIL_SENT");

    await ReservationService.updateStatus(pendingReservation.id, fixture.owner.id, "CONFIRMED");

    const approvedReservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: pendingReservation.id },
      include: { Transaction: true },
    });
    txn = approvedReservation.Transaction[0];

    expect(approvedReservation.status).toBe("CONFIRMED");
    expect(await countCustomerInvoices(approvedReservation.id)).toBe(0);
    expect(txn.payoutAmountToOwner).toBe(1060);
    expect(txn.payoutDueAt).toBeNull();
    expect(txn.payoutDoneAt).toBeNull();

    const today = istDateParts(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const activeWindow = new Date(
      `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}T06:00:00+05:30`,
    );
    const activeStartTime = "5:45 AM";
    const activeEndTime = "6:45 AM";
    const extensionEndTime = "7:15 AM";
    await prisma.reservation.update({
      where: { id: approvedReservation.id },
      data: {
        startDate: istDateOnly(activeWindow),
        startTime: activeStartTime,
        endTime: activeEndTime,
      },
    });

    await ReservationService.checkIn(approvedReservation.id, fixture.owner.id, { now: activeWindow });
    const extension = await prisma.extensionRequest.create({
      data: {
        reservationId: approvedReservation.id,
        durationMinutes: 30,
        oldEndTime: activeEndTime,
        requestedEndTime: extensionEndTime,
        extraAmount: 590,
        listingRateAtTime: 1500,
        paymentTokenHash: `qa_extension_${Date.now()}`,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
    const extensionTransaction = await prisma.transaction.create({
      data: {
        userId: fixture.customer.id,
        reservationId: approvedReservation.id,
        listingId: approvedReservation.listingId,
        bookingId: approvedReservation.bookingId,
        amount: 590,
        status: "SUCCESS",
        purpose: "EXTENSION",
        extensionRequestId: extension.id,
        description: "QA extension payment",
        paymentMethod: "Cashfree",
        cfTxnRef: `qa_ext_${Date.now()}`,
        cfOrderId: `qa_ext_order_${Date.now()}`,
        metadata: { reservationId: approvedReservation.id, extensionRequestId: extension.id },
      },
    });
    trackCreated("transaction", extensionTransaction.id);
    await PostBookingService.applyExtensionPayment(extensionTransaction.id);

    const appliedExtension = await prisma.extensionRequest.findUniqueOrThrow({ where: { id: extension.id } });
    const extendedReservation = await prisma.reservation.findUniqueOrThrow({ where: { id: approvedReservation.id } });
    expect(appliedExtension.status).toBe("PAID");
    expect(extendedReservation.endTime).toBe(extensionEndTime);

    const charge = await prisma.additionalCharge.create({
      data: {
        reservationId: approvedReservation.id,
        type: "SERVICE",
        items: [{ name: "Extra lighting", qty: 1, unitPrice: 590 }],
        totalAmount: 590,
        paymentTokenHash: `qa_charge_${Date.now()}`,
      },
    });
    const chargeTransaction = await prisma.transaction.create({
      data: {
        userId: fixture.customer.id,
        reservationId: approvedReservation.id,
        listingId: approvedReservation.listingId,
        bookingId: approvedReservation.bookingId,
        amount: 590,
        status: "SUCCESS",
        purpose: "ADDITIONAL_CHARGE",
        additionalChargeId: charge.id,
        description: "QA service charge",
        paymentMethod: "Cashfree",
        cfTxnRef: `qa_charge_${Date.now()}`,
        cfOrderId: `qa_charge_order_${Date.now()}`,
        metadata: { reservationId: approvedReservation.id, additionalChargeId: charge.id, type: "SERVICE" },
      },
    });
    trackCreated("transaction", chargeTransaction.id);
    await PostBookingService.applyAdditionalChargePayment(chargeTransaction.id);

    const appliedCharge = await prisma.additionalCharge.findUniqueOrThrow({ where: { id: charge.id } });
    const appliedChargeTransaction = await prisma.transaction.findUniqueOrThrow({ where: { id: chargeTransaction.id } });
    expect(appliedCharge.status).toBe("PAID");
    expect(appliedChargeTransaction.status).toBe("SUCCESS");
    expect(appliedChargeTransaction.payoutDueAt).toBeInstanceOf(Date);
    expect(await countCustomerInvoices(approvedReservation.id)).toBe(0);
    const inSessionReceipts = await prisma.paymentVoucher.findMany({
      where: { reservationId: approvedReservation.id, voucherType: "RECEIPT_VOUCHER" },
    });
    expect(inSessionReceipts).toHaveLength(3);
    for (const receipt of inSessionReceipts) expect(receipt.status).toBe("EMAIL_SENT");

    await ReservationService.complete(approvedReservation.id, fixture.owner.id);

    const completedReservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: pendingReservation.id },
      include: { Transaction: true },
    });
    txn = completedReservation.Transaction[0];

    expect(completedReservation.status).toBe("COMPLETED");
    expect(completedReservation.checkedInAt).toBeInstanceOf(Date);
    expect(completedReservation.completedAt).toBeInstanceOf(Date);
    expect(txn.payoutAmountToOwner).toBe(1060);
    expect(txn.payoutDueAt).toBeInstanceOf(Date);
    expect(txn.payoutDoneAt).toBeNull();

    const extensionTransactionAfterCompletion = await prisma.transaction.findUniqueOrThrow({ where: { id: extensionTransaction.id } });
    expect(extensionTransactionAfterCompletion.payoutDueAt).toBeInstanceOf(Date);

    [pendingInvoiceCount, pendingReceiptCount] = await Promise.all([
      prisma.invoice.count({
        where: {
          reservationId: pendingReservation.id,
          documentType: { in: CUSTOMER_INVOICE_TYPES },
        },
      }),
      prisma.paymentVoucher.count({
        where: { reservationId: pendingReservation.id, voucherType: "RECEIPT_VOUCHER" },
      }),
    ]);

    expect(pendingInvoiceCount).toBe(1);
    expect(pendingReceiptCount).toBe(3);
    const finalInvoice = await prisma.invoice.findFirstOrThrow({
      where: { reservationId: pendingReservation.id, documentType: { in: CUSTOMER_INVOICE_TYPES } },
    });
    expect(finalInvoice.invoiceUrl).toMatch(PRIVATE_DOCUMENT);
    expect(finalInvoice.status).toBe("EMAIL_SENT");
    expect(finalInvoice.transactionId).toBe(txn.id);
    expect([...finalInvoice.transactionIds].sort()).toEqual([txn.id, extensionTransaction.id, chargeTransaction.id].sort());
    expect(finalInvoice.totalAmount).toBe(2360);
    expect(finalInvoice.amount).toBe(2000);
    expect(finalInvoice.gstAmount).toBe(360);
    expect(finalInvoice.lineItems).toHaveLength(3);

    const lateCharge = await prisma.additionalCharge.create({
      data: {
        reservationId: pendingReservation.id,
        type: "SERVICE",
        items: [{ name: "Late cleaning", qty: 1, unitPrice: 236 }],
        totalAmount: 236,
        paymentTokenHash: `qa_late_charge_${Date.now()}`,
      },
    });
    const lateChargeTransaction = await prisma.transaction.create({
      data: {
        userId: fixture.customer.id,
        reservationId: pendingReservation.id,
        listingId: completedReservation.listingId,
        bookingId: completedReservation.bookingId,
        amount: 236,
        status: "PENDING",
        purpose: "ADDITIONAL_CHARGE",
        additionalChargeId: lateCharge.id,
        description: "QA late charge",
        paymentMethod: "Cashfree",
        cfTxnRef: `qa_late_charge_${Date.now()}`,
        cfOrderId: `qa_late_charge_order_${Date.now()}`,
        metadata: { reservationId: pendingReservation.id, additionalChargeId: lateCharge.id, type: "SERVICE" },
      },
    });
    trackCreated("transaction", lateChargeTransaction.id);
    await PostBookingService.applyAdditionalChargePayment(lateChargeTransaction.id);

    const supplementary = await prisma.invoice.findFirstOrThrow({
      where: { transactionId: lateChargeTransaction.id, documentType: { in: CUSTOMER_INVOICE_TYPES } },
    });
    expect(supplementary.id).not.toBe(finalInvoice.id);
    expect(supplementary.transactionIds).toEqual([]);
    expect(supplementary.totalAmount).toBe(236);
    expect(supplementary.status).toBe("EMAIL_SENT");
    expect(await countCustomerInvoices(pendingReservation.id)).toBe(2);

    await prisma.reservation.update({
      where: { id: pendingReservation.id },
      data: { completedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const reminders = await Promise.all([
      ReviewReminderService.sendForReservation(pendingReservation.id),
      ReviewReminderService.sendForReservation(pendingReservation.id),
    ]);
    expect(reminders.filter((result) => result.status === "sent")).toHaveLength(1);
    const remindedReservation = await prisma.reservation.findUniqueOrThrow({ where: { id: pendingReservation.id } });
    expect(remindedReservation.reviewReminderSentAt).toBeInstanceOf(Date);
  }, APPROVAL_FLOW_TIMEOUT_MS);

  it("legacy approval booking rejection refunds against receipt without creating a tax invoice", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: false,
      suffix: `reject-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    expect(result?.created).toBe(true);
    await asLegacyBooking(result!.reservationId);

    const pendingReservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: result!.reservationId },
      include: { Transaction: true },
    });
    trackCreated("reservation", pendingReservation.id);

    expect(pendingReservation.status).toBe("PENDING_APPROVAL");
    expect(await prisma.paymentVoucher.count({
      where: { reservationId: pendingReservation.id, voucherType: "RECEIPT_VOUCHER" },
    })).toBe(1);
    expect(await prisma.invoice.count({
      where: {
        reservationId: pendingReservation.id,
        documentType: { in: CUSTOMER_INVOICE_TYPES },
      },
    })).toBe(0);

    await ReservationService.updateStatus(pendingReservation.id, fixture.owner.id, "CANCELLED", "QA rejection");

    const rejectedReservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: pendingReservation.id },
      include: { Transaction: true },
    });
    const txn = rejectedReservation.Transaction[0];

    expect(rejectedReservation.status).toBe("CANCELLED");
    expect(txn.status).toBe("REFUNDED");
    expect(txn.payoutDueAt).toBeNull();
    expect(await prisma.reservationSlot.count({ where: { reservationId: pendingReservation.id } })).toBe(0);
    expect(await prisma.invoice.count({
      where: {
        reservationId: pendingReservation.id,
        documentType: { in: CUSTOMER_INVOICE_TYPES },
      },
    })).toBe(0);
    expect(await prisma.paymentVoucher.count({
      where: { reservationId: pendingReservation.id, voucherType: "REFUND_VOUCHER" },
    })).toBe(1);
    const rejectionRefundVoucher = await prisma.paymentVoucher.findFirst({
      where: { reservationId: pendingReservation.id, voucherType: "REFUND_VOUCHER" },
      orderBy: { createdAt: "desc" },
    });
    expect(rejectionRefundVoucher?.voucherUrl).toMatch(PRIVATE_DOCUMENT);
    expect(rejectionRefundVoucher?.status).toBe("EMAIL_SENT");
  });

  it("legacy customer cancellation while approval is pending refunds and closes the receipt", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: false,
      suffix: `cancel-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    const reservationId = result!.reservationId;
    trackCreated("reservation", reservationId);
    await asLegacyBooking(reservationId);

    await ReservationService.updateStatus(reservationId, fixture.customer.id, "CANCELLED");

    const cancelled = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
      include: { Transaction: true },
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.Transaction[0].status).toBe("REFUNDED");
    expect(await prisma.reservationSlot.count({ where: { reservationId } })).toBe(0);
    expect(await prisma.invoice.count({ where: { reservationId } })).toBe(0);
    expect(await prisma.paymentVoucher.count({
      where: { reservationId, voucherType: "REFUND_VOUCHER" },
    })).toBe(1);
    const cancellationRefundVoucher = await prisma.paymentVoucher.findFirst({
      where: { reservationId, voucherType: "REFUND_VOUCHER" },
      orderBy: { createdAt: "desc" },
    });
    expect(cancellationRefundVoucher?.voucherUrl).toMatch(PRIVATE_DOCUMENT);
    expect(cancellationRefundVoucher?.status).toBe("EMAIL_SENT");
  });

  it("legacy 24-hour pending approval expiry refunds, releases slots, and never creates an invoice", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: false,
      suffix: `timeout-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    const reservationId = result!.reservationId;
    trackCreated("reservation", reservationId);
    await asLegacyBooking(reservationId);

    const expiryResults = await ReservationService.expirePendingApprovalReservations(
      new Date(Date.now() + 25 * 60 * 60 * 1000),
      reservationId
    );
    expect(expiryResults).toContainEqual({ id: reservationId, status: "expired" });

    const expired = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
      include: { Transaction: true },
    });
    expect(expired.status).toBe("CANCELLED");
    expect(expired.rejectReason).toMatch(/did not respond in time/i);
    expect(expired.Transaction[0].status).toBe("REFUNDED");
    expect(await prisma.reservationSlot.count({ where: { reservationId } })).toBe(0);
    expect(await prisma.invoice.count({ where: { reservationId } })).toBe(0);
    expect(await prisma.paymentVoucher.count({
      where: { reservationId, voucherType: "REFUND_VOUCHER" },
    })).toBe(1);
    const expiryRefundVoucher = await prisma.paymentVoucher.findFirst({
      where: { reservationId, voucherType: "REFUND_VOUCHER" },
      orderBy: { createdAt: "desc" },
    });
    expect(expiryRefundVoucher?.voucherUrl).toMatch(PRIVATE_DOCUMENT);
    expect(expiryRefundVoucher?.status).toBe("EMAIL_SENT");
  });

  it("an instant studio approves a booking made with under 24 hours' notice", async () => {
    const fixture = await createServiceFlowFixture({ instantBooking: true, suffix: `short-notice-${Date.now()}` });
    const { startDate, startTime } = fixture.transaction.metadata as { startDate: string; startTime: string };
    const startAt = parseReservationTimeForDate(new Date(`${startDate}T00:00:00.000Z`), startTime)!;
    await prisma.transaction.update({ where: { id: fixture.transaction.id }, data: { createdAt: new Date(startAt.getTime() - 23 * 60 * 60 * 1000) } });

    const { reservationId } = (await ReservationService.createFromTransaction(fixture.transaction.id))!;
    trackCreated("reservation", reservationId);
    expect(await prisma.reservation.findUniqueOrThrow({ where: { id: reservationId } })).toMatchObject({ status: "PENDING_APPROVAL" });

    await ReservationService.approve(reservationId, fixture.owner.id);
    const approved = await prisma.reservation.findUniqueOrThrow({ where: { id: reservationId } });
    expect(approved.status).toBe("CONFIRMED");
    expect(approved.approvedAt).toBeInstanceOf(Date);
  });

  it("ends an unanswered request when its session starts, even inside 24 hours", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: false,
      suffix: `start-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    const reservationId = result!.reservationId;
    trackCreated("reservation", reservationId);
    const { startDate, startTime } = await prisma.reservation.findUniqueOrThrow({ where: { id: reservationId } });
    const startAt = parseReservationTimeForDate(startDate, startTime)!;
    await prisma.reservation.update({
      where: { id: reservationId },
      data: { createdAt: new Date(startAt.getTime() - 60 * 60 * 1000) },
    });

    const justBefore = new Date(startAt.getTime() - 60 * 1000);
    expect(await ReservationService.expirePendingApprovalReservations(justBefore, reservationId)).toEqual([]);

    expect(await ReservationService.expirePendingApprovalReservations(startAt, reservationId))
      .toContainEqual({ id: reservationId, status: "expired" });
    const expired = await prisma.reservation.findUniqueOrThrow({ where: { id: reservationId } });
    expect(expired.status).not.toBe("PENDING_APPROVAL");
    expect(await prisma.reservationSlot.count({ where: { reservationId } })).toBe(0);
  });

  it("historical terminal status makes an otherwise-due legacy booking a no-op", async () => {
    const fixture = await createServiceFlowFixture({
      instantBooking: false,
      suffix: `terminal-${Date.now()}`,
    });

    const result = await ReservationService.createFromTransaction(fixture.transaction.id);
    const reservationId = result!.reservationId;
    trackCreated("reservation", reservationId);
    await asLegacyBooking(reservationId);
    await prisma.reservation.update({
      where: { id: reservationId },
      data: { status: "CANCELLED", rejectReason: "Historical job cleanup" },
    });

    const expiryResults = await ReservationService.expirePendingApprovalReservations(
      new Date(Date.now() + 25 * 60 * 60 * 1000),
      reservationId,
    );
    expect(expiryResults).toEqual([]);

    const unchanged = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
      include: { Transaction: true },
    });
    expect(unchanged.status).toBe("CANCELLED");
    expect(unchanged.Transaction[0].status).toBe("SUCCESS");
    expect(await prisma.paymentVoucher.count({
      where: { reservationId, voucherType: "REFUND_VOUCHER" },
    })).toBe(0);
  });
});
