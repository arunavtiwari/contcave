import crypto from "node:crypto";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { getCurrentMonthToDatePeriod, InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { payoutGstOwner } from "@/lib/payout/ownerPayout";
import { payoutTransactionSelect, transactionPayoutFields } from "@/lib/payout/transactionPayout";

import { prisma, qaEmail, qaPhone } from "./db";
import { validGstin } from "./gstin";
import { trackCreated } from "./run-state";

export const STUDIO_GSTIN = validGstin("29", "ABCCA1234F");
const HOUR = 60 * 60 * 1000;

const reservationIds: string[] = [];

/** Removes what cancelling and paying these bookings wrote; the bookings themselves are tracked. */
export async function deleteStudioBookingRecords() {
  const recoveries = await prisma.studioRecovery.findMany({ where: { reservationId: { in: reservationIds } }, select: { id: true } });
  await prisma.recoveryDeduction.deleteMany({ where: { recoveryId: { in: recoveries.map((recovery) => recovery.id) } } });
  await prisma.paymentRefund.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.studioRecovery.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.auditLog.deleteMany({ where: { resource: "Reservation", resourceId: { in: reservationIds } } });
  await prisma.reservationChatMessage.deleteMany({ where: { reservationId: { in: reservationIds } } });
}

export const october = { periodStart: new Date("2026-09-30T18:30:00.000Z"), periodEnd: new Date("2026-10-31T18:29:59.999Z") };

export function thisMonth() {
  const start = getCurrentMonthToDatePeriod().start;
  const ist = new Date(start.getTime() + 330 * 60 * 1000);
  return { periodStart: start, periodEnd: new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1) - 330 * 60 * 1000 - 1) };
}

function istSlot(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60 * 1000).toISOString();
  return { startDate: new Date(`${ist.slice(0, 10)}T00:00:00.000Z`), time: ist.slice(11, 16) };
}

/** A paid V2 booking of ₹2,832 (₹2,400 + GST), its payout breakdown stored as at payment: by default at a GST studio in Karnataka, with `gstin: null` at a studio without GST. */
export async function studioBooking(name: string, params: { startsInHours: number; status: "CONFIRMED" | "COMPLETED"; gstin?: string | null; propertyStateCode?: string }) {
  const { gstin = STUDIO_GSTIN, propertyStateCode = "29" } = params;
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
    data: { userId: owner.id, accountHolderName: "QA Owner", bankName: "QA Bank", accountNumber: "1234567890", ifscCode: "HDFC0001234", companyName: `QA Commission Studio Pvt Ltd ${suffix}`, ...(gstin ? { gstin } : { pan: "ABCCA1234F" }) },
  });
  trackCreated("paymentDetails", paymentDetails.id);
  const listing = await prisma.listing.create({
    data: {
      slug: `qa-commission-${suffix}`.toLowerCase(), title: `QA Commission Studio ${suffix}`, description: "<p>QA commission studio</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"], category: "Indoor Studio", locationValue: "Bengaluru",
      actualLocation: { display_name: "Bengaluru, Karnataka", state: "Karnataka" }, propertyStateCode, price: 1200, userId: owner.id,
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
      invoiceFlow: "V2",
      ...(gstin
        ? { sellerType: "STUDIO", sellerGstin: gstin, sellerLegalName: paymentDetails.companyName, sellerStateCode: gstin.slice(0, 2) }
        : { sellerType: "ARKANET", sellerGstin: ARKANET_VENTURES_GST.gstin, sellerLegalName: ARKANET_VENTURES_GST.companyName, sellerStateCode: ARKANET_VENTURES_GST.stateCode }),
    },
    include: { listing: true },
  });
  trackCreated("reservation", reservation.id);
  reservationIds.push(reservation.id);

  const base = await prisma.transaction.create({
    data: {
      userId: customer.id, listingId: listing.id, reservationId: reservation.id, bookingId: reservation.bookingId, amount: 2832, status: "SUCCESS",
      purpose: "BASE_BOOKING", cfOrderId: `qa_commission_order_${suffix}`, cfTxnRef: `qa_commission_${suffix}`, gstOwnedBy: gstin ? "STUDIO" : "ARKANET", baseAmountBeforeGst: 2400,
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

/** Runs the production month-end job for a period (emails off, this owner only) and returns the owner's V2 documents of that month. */
export async function monthEnd(ownerId: string, period: { periodStart: Date; periodEnd: Date }) {
  await InvoiceService.processMonthlyOwnerInvoices({ ...period, sendEmails: false, ownerIds: [ownerId] });
  const documents = await prisma.invoice.findMany({
    where: { userId: ownerId, invoiceFlow: "V2", recipientType: "OWNER", periodStart: { gte: period.periodStart, lte: period.periodEnd } },
    orderBy: { createdAt: "asc" },
  });
  documents.forEach((document) => trackCreated("invoice", document.id));
  return documents;
}

