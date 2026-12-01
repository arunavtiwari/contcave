import "server-only";

import { type BookingDownload, bookingDownloads, type OwnerMonthlyInvoice } from "@/lib/admin/bookingDownloads";
import { OWNER_MONTHLY_INVOICE_TYPES } from "@/lib/invoice/monthlyOwnerScope";
import prisma from "@/lib/prismadb";

export async function getOwnerMonthlyInvoices(
  ownerIds: string[],
  period: { start: Date; end: Date }
): Promise<Map<string, OwnerMonthlyInvoice[]>> {
  const byOwner = new Map<string, OwnerMonthlyInvoice[]>();
  if (ownerIds.length === 0) return byOwner;
  const invoices = await prisma.invoice.findMany({
    where: {
      documentType: { in: [...OWNER_MONTHLY_INVOICE_TYPES] },
      userId: { in: ownerIds },
      periodStart: { gte: period.start, lte: period.end },
    },
    select: { id: true, documentType: true, userId: true, invoiceUrl: true },
    orderBy: { createdAt: "desc" },
  });
  for (const { id, userId, invoiceUrl, documentType } of invoices) {
    const ownerType = OWNER_MONTHLY_INVOICE_TYPES.find((type) => type === documentType);
    if (invoiceUrl && ownerType) byOwner.set(userId, [...(byOwner.get(userId) ?? []), { id, documentType: ownerType }]);
  }
  return byOwner;
}

export async function getBookingDownloads(reservationIds: string[]): Promise<Record<string, BookingDownload[]>> {
  if (reservationIds.length === 0) return {};
  const byReservation = { reservationId: { in: reservationIds } };

  const [invoices, vouchers] = await Promise.all([
    prisma.invoice.findMany({
      where: { ...byReservation, documentType: { notIn: [...OWNER_MONTHLY_INVOICE_TYPES] } },
      select: { id: true, reservationId: true, invoiceUrl: true, createdAt: true, documentType: true, transaction: { select: { purpose: true } } },
    }),
    prisma.paymentVoucher.findMany({
      where: byReservation,
      select: { id: true, reservationId: true, voucherUrl: true, voucherType: true, createdAt: true, transaction: { select: { purpose: true } } },
    }),
  ]);

  return Object.fromEntries(reservationIds.map((reservationId) => [reservationId, bookingDownloads({
    customerInvoices: invoices
      .filter((invoice) => invoice.reservationId === reservationId && invoice.invoiceUrl)
      .map((invoice) => ({ id: invoice.id, createdAt: invoice.createdAt, documentType: invoice.documentType, purpose: invoice.transaction?.purpose ?? null })),
    vouchers: vouchers
      .filter((voucher) => voucher.reservationId === reservationId && voucher.voucherUrl)
      .map((voucher) => ({ id: voucher.id, createdAt: voucher.createdAt, voucherType: voucher.voucherType, purpose: voucher.transaction?.purpose ?? null })),
  })]));
}
