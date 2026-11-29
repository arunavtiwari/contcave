import "server-only";

import { type BookingDownload, bookingDownloads, lineItemBookingRefs, type OwnerMonthlyInvoice } from "@/lib/admin/bookingDownloads";
import { OWNER_MONTHLY_INVOICE_TYPES } from "@/lib/invoice/monthlyOwnerScope";
import prisma from "@/lib/prismadb";

async function getOwnerMonthlyInvoices(reservations: Array<{ startDate: Date; listing: { userId: string } }>): Promise<OwnerMonthlyInvoice[]> {
  if (reservations.length === 0) return [];
  const startTimes = reservations.map((reservation) => reservation.startDate.getTime());
  const invoices = await prisma.invoice.findMany({
    where: {
      documentType: { in: [...OWNER_MONTHLY_INVOICE_TYPES] },
      userId: { in: [...new Set(reservations.map((reservation) => reservation.listing.userId))] },
      periodStart: { not: null, lte: new Date(Math.max(...startTimes)) },
      periodEnd: { not: null, gte: new Date(Math.min(...startTimes)) },
    },
    select: { id: true, documentType: true, userId: true, invoiceUrl: true, lineItems: true },
    orderBy: { createdAt: "desc" },
  });
  return invoices.flatMap(({ id, userId, invoiceUrl, documentType, lineItems }) => {
    const ownerType = OWNER_MONTHLY_INVOICE_TYPES.find((type) => type === documentType);
    return invoiceUrl && ownerType ? [{ id, userId, documentType: ownerType, bookingRefs: lineItemBookingRefs(lineItems) }] : [];
  });
}

export async function getBookingDownloads(reservationIds: string[]): Promise<Record<string, BookingDownload[]>> {
  if (reservationIds.length === 0) return {};
  const byReservation = { reservationId: { in: reservationIds } };

  const [reservations, invoices, vouchers] = await Promise.all([
    prisma.reservation.findMany({
      where: { id: { in: reservationIds } },
      select: {
        id: true,
        bookingId: true,
        startDate: true,
        listing: { select: { userId: true } },
      },
    }),
    prisma.invoice.findMany({
      where: byReservation,
      select: { id: true, reservationId: true, invoiceUrl: true, createdAt: true, transaction: { select: { purpose: true } } },
    }),
    prisma.paymentVoucher.findMany({
      where: byReservation,
      select: { id: true, reservationId: true, voucherUrl: true, voucherType: true, createdAt: true, transaction: { select: { purpose: true } } },
    }),
  ]);
  const monthlyInvoices = await getOwnerMonthlyInvoices(reservations);

  return Object.fromEntries(reservations.map((reservation) => [reservation.id, bookingDownloads({
    bookingId: reservation.bookingId,
    ownerId: reservation.listing.userId,
    customerInvoices: invoices
      .filter((invoice) => invoice.reservationId === reservation.id && invoice.invoiceUrl)
      .map((invoice) => ({ id: invoice.id, createdAt: invoice.createdAt, purpose: invoice.transaction?.purpose ?? null })),
    vouchers: vouchers
      .filter((voucher) => voucher.reservationId === reservation.id && voucher.voucherUrl)
      .map((voucher) => ({ id: voucher.id, createdAt: voucher.createdAt, voucherType: voucher.voucherType, purpose: voucher.transaction?.purpose ?? null })),
  }, monthlyInvoices)]));
}
