"use server";

import { InvoiceDocumentType, InvoiceStatus, PaymentVoucherStatus, PaymentVoucherType, Prisma, ReservationStatus, TransactionStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction } from "@/lib/actions-utils";
import { type BookingDownload, byPurpose, customerDocumentKind, documentLabel, PAYMENT_PURPOSE_LABELS } from "@/lib/admin/bookingDownloads";
import { getBookingDownloads, getOwnerMonthlyInvoices } from "@/lib/admin/bookingDownloadsQuery";
import { type AdminBookingTab, bookingTabFor, bookingTabsFor, showsBookingDownloads } from "@/lib/admin/bookingTabs";
import { countDamageClaims, findDamageClaims } from "@/lib/admin/damageClaims";
import { financeMonthOptions, isMonthClosed, monthLabel, referenceInFollowingMonth, resolveFinanceMonth } from "@/lib/admin/financeMonth";
import {
  groupBookingsByOwner,
  GST_STATUS_LABELS,
  type MonthlyDocumentState,
  monthlyDocumentState,
  type OwnerGstStatus,
  ownerGstStatus,
  pageOwnerGroups,
} from "@/lib/admin/financeOwnerGroups";
import { countGenerationFailures, findGenerationFailures, type GenerationFailure } from "@/lib/admin/generationFailures";
import { requirePermission } from "@/lib/admin/guard";
import {
  createOfflineBooking,
  getAdminStudioForOfflineBooking,
  getAdminStudiosForOfflineBooking,
} from "@/lib/admin/offlineBooking";
import { pageSkip, parseAdminPage } from "@/lib/admin/pagination";
import { UserFacingError } from "@/lib/errors";
import { CUSTOMER_DOCUMENT_TYPES, CUSTOMER_INVOICE_TYPES, invoiceCoveredTransactionIds } from "@/lib/invoice/documentTypes";
import { invoiceableTransactionWhere } from "@/lib/invoice/documentTypes";
import { isV2 } from "@/lib/invoice/flow";
import { OWNER_MONTHLY_INVOICE_TYPES } from "@/lib/invoice/monthlyOwnerScope";
import { getCurrentMonthToDatePeriod, getPreviousMonthPeriod, InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { type PayoutBreakdown, transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { isDamageCharge } from "@/lib/payout/fyGross";
import { PayoutService } from "@/lib/payout/service";
import { hasValidGST } from "@/lib/payout/utils";
import { PostBookingService } from "@/lib/post-booking/service";
import prisma from "@/lib/prismadb";
import { RefundService } from "@/lib/refund/service";
import { CancellationService } from "@/lib/reservation/cancellation";
import { canCancel, type CancellationKind } from "@/lib/reservation/cancellationPolicy";
import { rolesWith } from "@/lib/user/permissions";
import { objectIdSchema } from "@/schemas/common";
import { createAdminOfflineBookingSchema } from "@/schemas/offlineBooking";
import { adminCancelBookingSchema, adminRefundBookingSchema, manualRefundFrom } from "@/schemas/reservation";

type AdminGstModel = "GST_STUDIO_AGENT" | "NON_GST_PRINCIPAL" | "UNKNOWN";

export type AdminBookingDetail = {
  createdAt: string;
  gstModel: AdminGstModel;
  gstOwner?: string | null;
  vouchers: AdminVoucherRow[];
  rejectReason?: string | null;
  billingCompany?: string | null;
  billingGstin?: string | null;
  billingAddress?: string | null;
  selectedAddons: unknown;
  pricingSnapshot: unknown;
  selectedSetIds: string[];
  selectedSets: Array<{
    id: string;
    name: string;
    price: number;
    description?: string | null;
  }>;
  selectedPackage?: {
    id: string;
    title: string;
    offeredPrice: number;
    durationHours: number;
    description?: string | null;
    features: string[];
  } | null;
  listing: {
    id: string;
    locationValue: string;
    propertyStateCode?: string | null;
    hasSets: boolean;
  };
  payments: AdminBookingPayment[];
  totalCollected: number;
  /** V2 bookings: the cancellations ContCave can make now, and whether money can still be refunded. */
  cancellationKinds: CancellationKind[];
  canRefund: boolean;
  /** On the new invoicing flow: the legacy payout model and PAN entity don't apply. */
  v2: boolean;
  refundAmount: number | null;
  recovery: { amount: number; recoveredAmount: number } | null;
};

export type AdminBookingPayment = {
  id: string;
  label: string;
  amount: number;
  createdAt: string;
  paymentMethod: string;
  cfTxnRef?: string | null;
  invoices: Array<{
    id: string;
    label: string;
    invoiceNumber: string;
    status: InvoiceStatus;
    url?: string;
  }>;
};

export type AdminBookingRow = {
  id: string;
  bookingId: string;
  customerName: string;
  ownerName: string;
  studioName: string;
  studioLocation: string;
  amount: number;
  startDate: string;
  startTime: string;
  endTime: string;
  lifecycleStatus: ReservationStatus;
  paymentStatus: TransactionStatus | "NO_PAYMENT";
  customerInvoiceNumber?: string | null;
  customerInvoiceId?: string | null;
  customerInvoiceStatus?: InvoiceStatus | null;
  customerInvoiceUrl?: string | null;
  customerInvoiceEmailSentAt?: string | null;
};

export type AdminDocumentRow = {
  id: string;
  kind: GenerationFailure["kind"];
  /** Failures tab: the email failed, or the document was never generated. */
  problem?: "delivery" | "generation";
  number: string;
  documentType: InvoiceDocumentType | PaymentVoucherType;
  status: InvoiceStatus | PaymentVoucherStatus;
  recipientName: string;
  bookingId: string | null;
  amount: number;
  issuedAt: string | null;
  emailSentAt: string | null;
  emailError: string | null;
  url: string;
  createdAt: string;
};

type AdminVoucherRow = {
  id: string;
  voucherNumber: string;
  voucherType: PaymentVoucherType;
  status: PaymentVoucherStatus;
  recipientName: string;
  bookingId?: string | null;
  amount: number;
  issuedAt?: string | null;
  emailSentAt?: string | null;
  emailError?: string | null;
  retryCount: number;
  voucherUrl: string;
  reservationMarkedForDeletion?: boolean | null;
};

export type AdminPayoutRow = {
  id: string;
  bookingId?: string | null;
  ownerName: string;
  studioName: string;
  vendorConfigured: boolean;
  amount: number;
  payoutAmount?: number | null;
  payoutSplitAt?: string | null;
  payoutDoneAt?: string | null;
  status: TransactionStatus;
  breakdown: PayoutBreakdown | null;
  v2: boolean;
};

export type AdminAuditRow = {
  id: string;
  action: string;
  resourceId?: string | null;
  createdAt: string;
  metadata?: unknown;
};

const bookingRowSelect = {
  id: true,
  bookingId: true,
  totalPrice: true,
  startDate: true,
  startTime: true,
  endTime: true,
  status: true,
  user: { select: { name: true, email: true } },
  listing: {
    select: {
      title: true,
      locationValue: true,
      user: { select: { name: true, email: true } },
    },
  },
  Transaction: {
    where: { purpose: "BASE_BOOKING" },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { status: true, gstOwnedBy: true },
  },
} satisfies Prisma.ReservationSelect;

type BookingRowSource = Prisma.ReservationGetPayload<{ select: typeof bookingRowSelect }>;

const ownerNameOf = (owner: { name: string | null; email: string | null }) => owner.name || owner.email || "Owner";

function toBookingRow(reservation: BookingRowSource): AdminBookingRow {
  return {
    id: reservation.id,
    bookingId: reservation.bookingId,
    customerName: reservation.user.name || reservation.user.email || "Customer",
    ownerName: ownerNameOf(reservation.listing.user),
    studioName: reservation.listing.title,
    studioLocation: reservation.listing.locationValue,
    amount: reservation.totalPrice,
    startDate: reservation.startDate.toISOString(),
    startTime: reservation.startTime,
    endTime: reservation.endTime,
    lifecycleStatus: reservation.status,
    paymentStatus: reservation.Transaction[0]?.status || "NO_PAYMENT",
  };
}

function iso(value?: Date | null) {
  return value ? value.toISOString() : null;
}

function readBillingSnapshot(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const snapshot = value as Record<string, unknown>;
  return {
    companyName: typeof snapshot.companyName === "string" ? snapshot.companyName : null,
    gstin: typeof snapshot.gstin === "string" ? snapshot.gstin : null,
    billingAddress: typeof snapshot.billingAddress === "string" ? snapshot.billingAddress : null,
  };
}

const FAILED_DELIVERY_STATUSES = ["EMAIL_FAILED", "DELIVERY_BLOCKED", "RETRYING"] as const;
const LIVE_RESERVATION = { is: { markedForDeletion: { not: true } } } satisfies Prisma.ReservationNullableScalarRelationFilter;

const visibleVoucherWhere: Prisma.PaymentVoucherWhereInput = {
  OR: [{ reservationId: null }, { reservation: LIVE_RESERVATION }],
};
/** Delivery failures with a stored PDF; a document without one is listed once, as a generation failure. */
const failedVoucherWhere: Prisma.PaymentVoucherWhereInput = {
  AND: [visibleVoucherWhere, { status: { in: [...FAILED_DELIVERY_STATUSES] } }, { voucherUrl: { not: "" } }],
};

const ownerInvoiceWhere: Prisma.InvoiceWhereInput = {
  documentType: { in: [...OWNER_MONTHLY_INVOICE_TYPES] },
};
const failedInvoiceWhere: Prisma.InvoiceWhereInput = {
  AND: [
    { OR: [{ status: { in: [...FAILED_DELIVERY_STATUSES] } }, { emailError: { not: null } }] },
    { OR: [ownerInvoiceWhere, { reservation: LIVE_RESERVATION }] },
    { invoiceUrl: { not: "" } },
  ],
};

const documentOrder = { createdAt: "desc" } as const;

const documentBaseSelect = {
  id: true,
  status: true,
  amount: true,
  issuedAt: true,
  emailSentAt: true,
  emailError: true,
  createdAt: true,
  user: { select: { name: true, email: true } },
  reservation: { select: { bookingId: true } },
} as const;

const invoiceDocumentSelect = {
  ...documentBaseSelect,
  invoiceNumber: true,
  documentType: true,
  totalAmount: true,
  invoiceUrl: true,
} satisfies Prisma.InvoiceSelect;

const voucherDocumentSelect = {
  ...documentBaseSelect,
  voucherNumber: true,
  voucherType: true,
  voucherUrl: true,
} satisfies Prisma.PaymentVoucherSelect;

const recipientNameOf = (user: { name: string | null; email: string | null }) => user.name || user.email || "Recipient";

function invoiceDocument(invoice: Prisma.InvoiceGetPayload<{ select: typeof invoiceDocumentSelect }>): AdminDocumentRow {
  return {
    id: invoice.id,
    kind: "invoice",
    number: invoice.invoiceNumber,
    documentType: invoice.documentType,
    status: invoice.status,
    recipientName: recipientNameOf(invoice.user),
    bookingId: invoice.reservation?.bookingId ?? null,
    amount: invoice.totalAmount,
    issuedAt: iso(invoice.issuedAt),
    emailSentAt: iso(invoice.emailSentAt),
    emailError: invoice.emailError,
    url: invoice.invoiceUrl ? `/api/documents/invoices/${invoice.id}` : "",
    createdAt: invoice.createdAt.toISOString(),
  };
}

function voucherDocument(voucher: Prisma.PaymentVoucherGetPayload<{ select: typeof voucherDocumentSelect }>): AdminDocumentRow {
  return {
    id: voucher.id,
    kind: "voucher",
    number: voucher.voucherNumber,
    documentType: voucher.voucherType,
    status: voucher.status,
    recipientName: recipientNameOf(voucher.user),
    bookingId: voucher.reservation?.bookingId ?? null,
    amount: voucher.amount,
    issuedAt: iso(voucher.issuedAt),
    emailSentAt: iso(voucher.emailSentAt),
    emailError: voucher.emailError,
    url: voucher.voucherUrl ? `/api/documents/vouchers/${voucher.id}` : "",
    createdAt: voucher.createdAt.toISOString(),
  };
}

function generationFailureRow(failure: GenerationFailure): AdminDocumentRow {
  return { ...failure, status: "GENERATED", issuedAt: null, emailSentAt: null, emailError: null, url: "", problem: "generation" };
}

const newestFirst = (a: AdminDocumentRow, b: AdminDocumentRow) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

async function findDocuments(tab: AdminBookingTab, skip: number, take: number): Promise<AdminDocumentRow[]> {
  if (tab === "ownerInvoices") {
    const invoices = await prisma.invoice.findMany({ where: ownerInvoiceWhere, select: invoiceDocumentSelect, orderBy: documentOrder, skip, take });
    return invoices.map(invoiceDocument);
  }
  if (tab === "vouchers") {
    const vouchers = await prisma.paymentVoucher.findMany({ where: visibleVoucherWhere, select: voucherDocumentSelect, orderBy: documentOrder, skip, take });
    return vouchers.map(voucherDocument);
  }
  if (tab !== "failures") return [];
  const window = skip + take;
  const [invoices, vouchers, notGenerated] = await Promise.all([
    prisma.invoice.findMany({ where: failedInvoiceWhere, select: invoiceDocumentSelect, orderBy: documentOrder, take: window }),
    prisma.paymentVoucher.findMany({ where: failedVoucherWhere, select: voucherDocumentSelect, orderBy: documentOrder, take: window }),
    findGenerationFailures(window),
  ]);
  const delivery = [...invoices.map(invoiceDocument), ...vouchers.map(voucherDocument)].map((row) => ({ ...row, problem: "delivery" as const }));
  return [...delivery, ...notGenerated.map(generationFailureRow)].sort(newestFirst).slice(skip, window);
}

const payoutWhere: Prisma.TransactionWhereInput = {
  OR: [
    { payoutAmountToOwner: { not: null } },
    { payoutSplitAt: { not: null } },
    { payoutDoneAt: { not: null } },
  ],
};
const auditWhere: Prisma.AuditLogWhereInput = { resource: { in: ["Invoice", "PaymentVoucher"] } };

type InvoiceCounts = {
  ownerInvoices: number;
  customerInvoices: number;
  pendingCustomerInvoices: number;
};

async function getInvoiceCounts(): Promise<InvoiceCounts> {
  const result = (await prisma.invoice.aggregateRaw({
    pipeline: [
      {
        $facet: {
          ownerInvoices: [{ $match: { documentType: { $in: OWNER_MONTHLY_INVOICE_TYPES } } }, { $count: "total" }],
          customerInvoices: [{ $match: { documentType: { $in: CUSTOMER_INVOICE_TYPES } } }, { $count: "total" }],
          pendingCustomerInvoices: [
            {
              $match: {
                documentType: { $in: CUSTOMER_INVOICE_TYPES },
                $or: [{ emailSentAt: null }, { emailSentAt: { $exists: false } }],
              },
            },
            { $count: "total" },
          ],
        },
      },
    ] as unknown as Prisma.InputJsonValue[],
  })) as unknown as Array<Record<keyof InvoiceCounts, Array<{ total?: number }> | undefined>>;

  const facet = result[0];
  const read = (key: keyof InvoiceCounts) => facet?.[key]?.[0]?.total ?? 0;

  return {
    ownerInvoices: read("ownerInvoices"),
    customerInvoices: read("customerInvoices"),
    pendingCustomerInvoices: read("pendingCustomerInvoices"),
  };
}

export async function getAdminBookingOperations(
  params: { page?: unknown; pageSize?: unknown; tab?: unknown } = {}
) {
  const currentUser = await requirePermission("bookings.view");

  const { page, pageSize } = parseAdminPage(params);
  const allowedTabs = bookingTabsFor(currentUser.role);
  const allows = (key: AdminBookingTab) => allowedTabs.some((allowed) => allowed.key === key);
  const tab = bookingTabFor(currentUser.role, params.tab);
  const skip = pageSkip({ page, pageSize });

  const [
    reservations,
    bookingTotal,
    documents,
    payouts,
    audits,
    invoiceCounts,
    voucherTotal,
    failedInvoiceTotal,
    failedVoucherTotal,
    notGeneratedTotal,
    payoutTotal,
    auditTotal,
    damageClaims,
    damageClaimTotal,
  ] = await Promise.all([
    tab === "bookings" ? prisma.reservation.findMany({
      select: {
        ...bookingRowSelect,
        invoices: {
          where: {
            documentType: { in: CUSTOMER_INVOICE_TYPES },
            transaction: { is: { purpose: "BASE_BOOKING" } },
          },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            invoiceUrl: true,
            emailSentAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }) : Promise.resolve([]),
    prisma.reservation.count(),
    findDocuments(tab, skip, pageSize),
    tab === "payouts" ? prisma.transaction.findMany({
      where: payoutWhere,
      select: {
        id: true,
        bookingId: true,
        amount: true,
        payoutAmountToOwner: true,
        payoutSplitAt: true,
        payoutDoneAt: true,
        metadata: true,
        status: true,
        reservation: {
          select: {
            bookingId: true,
            invoiceFlow: true,
            listing: {
              select: {
                title: true,
                user: {
                  select: {
                    name: true,
                    email: true,
                    paymentDetails: { select: { cashfreeVendorId: true, vendorIdIV: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }) : Promise.resolve([]),
    tab === "audit" ? prisma.auditLog.findMany({
      where: auditWhere,
      select: {
        id: true,
        action: true,
        resourceId: true,
        createdAt: true,
        metadata: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }) : Promise.resolve([]),
    getInvoiceCounts(),
    allows("vouchers") ? prisma.paymentVoucher.count({ where: visibleVoucherWhere }) : Promise.resolve(0),
    allows("failures") ? prisma.invoice.count({ where: failedInvoiceWhere }) : Promise.resolve(0),
    allows("failures") ? prisma.paymentVoucher.count({ where: failedVoucherWhere }) : Promise.resolve(0),
    allows("failures") ? countGenerationFailures() : Promise.resolve(0),
    allows("payouts") ? prisma.transaction.count({ where: payoutWhere }) : Promise.resolve(0),
    allows("audit") ? prisma.auditLog.count({ where: auditWhere }) : Promise.resolve(0),
    tab === "damageClaims" ? findDamageClaims(skip, pageSize) : Promise.resolve([]),
    allows("damageClaims") ? countDamageClaims() : Promise.resolve(0),
  ]);

  const bookingRows: AdminBookingRow[] = reservations.map((reservation) => {
    const customerInvoice = reservation.invoices[0];

    return {
      ...toBookingRow(reservation),
      customerInvoiceId: customerInvoice?.id,
      customerInvoiceNumber: customerInvoice?.invoiceNumber,
      customerInvoiceStatus: customerInvoice?.status,
      customerInvoiceUrl: customerInvoice?.invoiceUrl ? `/api/documents/invoices/${customerInvoice.id}` : undefined,
      customerInvoiceEmailSentAt: iso(customerInvoice?.emailSentAt),
    };
  });

  const payoutRows: AdminPayoutRow[] = payouts.map((txn) => ({
    id: txn.id,
    bookingId: txn.bookingId || txn.reservation?.bookingId,
    ownerName: txn.reservation?.listing.user.name || txn.reservation?.listing.user.email || "Owner",
    studioName: txn.reservation?.listing.title || "Studio",
    vendorConfigured: Boolean(
      txn.reservation?.listing.user.paymentDetails?.cashfreeVendorId
      && txn.reservation.listing.user.paymentDetails.vendorIdIV
    ),
    amount: txn.amount,
    payoutAmount: txn.payoutAmountToOwner,
    payoutSplitAt: iso(txn.payoutSplitAt),
    payoutDoneAt: iso(txn.payoutDoneAt),
    status: txn.status,
    breakdown: transactionPayoutBreakdown(txn.metadata),
    v2: Boolean(txn.reservation && isV2(txn.reservation)),
  }));

  const auditRows: AdminAuditRow[] = audits.map((audit) => ({
    id: audit.id,
    action: audit.action,
    resourceId: audit.resourceId,
    createdAt: audit.createdAt.toISOString(),
    metadata: audit.metadata,
  }));

  const countByTab: Record<AdminBookingTab, number> = {
    bookings: bookingTotal,
    ownerInvoices: invoiceCounts.ownerInvoices,
    vouchers: voucherTotal,
    payouts: payoutTotal,
    failures: failedInvoiceTotal + failedVoucherTotal + notGeneratedTotal,
    audit: auditTotal,
    damageClaims: damageClaimTotal,
  };
  const tabCounts: Partial<Record<AdminBookingTab, number>> = Object.fromEntries(
    allowedTabs.map(({ key }) => [key, countByTab[key]])
  );

  return {
    activeTab: tab,
    operationPage: page,
    operationPageSize: pageSize,
    operationTotal: countByTab[tab],
    tabCounts,
    customerInvoiceTotal: invoiceCounts.customerInvoices,
    pendingCustomerInvoiceTotal: invoiceCounts.pendingCustomerInvoices,
    bookings: bookingRows,
    documents,
    payouts: payoutRows,
    audits: auditRows,
    damageClaims,
  };
}

export type FinanceOwnerGroup = MonthlyDocumentState & {
  ownerId: string;
  ownerName: string;
  gstStatus: OwnerGstStatus;
  studioCount: number;
  bookingCount: number;
  totalAmount: number;
  bookings: AdminBookingRow[];
};

async function requireFinanceView() {
  const currentUser = await requirePermission("documents.view");
  if (!showsBookingDownloads(currentUser.role)) throw new Error("Unauthorized");
  return currentUser;
}

async function getFinanceMonthGroups(month: string, currentMonth: string): Promise<FinanceOwnerGroup[]> {
  const period = getPreviousMonthPeriod(referenceInFollowingMonth(month));
  const reservations = await prisma.reservation.findMany({
    where: { markedForDeletion: { not: true }, startDate: { gte: period.start, lte: period.end } },
    select: {
      ...bookingRowSelect,
      listingId: true,
      listing: { select: { ...bookingRowSelect.listing.select, userId: true } },
    },
  });
  const payments = await prisma.transaction.findMany({
    where: { ...invoiceableTransactionWhere, reservationId: { in: reservations.map((reservation) => reservation.id) } },
    select: { reservationId: true, amount: true },
  });
  const paidByReservation = new Map<string, number>();
  for (const { reservationId, amount } of payments) {
    if (reservationId) paidByReservation.set(reservationId, (paidByReservation.get(reservationId) ?? 0) + amount);
  }

  const groups = groupBookingsByOwner(reservations.map((reservation) => ({
    ownerId: reservation.listing.userId,
    ownerName: ownerNameOf(reservation.listing.user),
    listingId: reservation.listingId,
    amount: paidByReservation.get(reservation.id) ?? 0,
    startDate: reservation.startDate,
    gstOwnedBy: reservation.Transaction[0]?.gstOwnedBy ?? null,
    row: toBookingRow(reservation),
  })));
  const ownerIds = groups.map((group) => group.ownerId);

  const [monthlyInvoices, gstProfiles] = await Promise.all([
    getOwnerMonthlyInvoices(ownerIds, period),
    prisma.paymentDetails.findMany({
      where: { userId: { in: ownerIds } },
      select: { userId: true, companyName: true, gstin: true },
    }),
  ]);
  const profileHasGst = new Map(gstProfiles.map((profile) => [profile.userId, hasValidGST(profile)]));
  const monthClosed = isMonthClosed(month, currentMonth);

  return groups.map(({ gstOwners, ...group }) => ({
    ...group,
    gstStatus: ownerGstStatus(gstOwners, profileHasGst.get(group.ownerId) ?? false),
    ...monthlyDocumentState(monthlyInvoices.get(group.ownerId) ?? [], monthClosed),
  }));
}

export async function getFinanceBookingsByOwner(params: { month?: unknown; page?: unknown; pageSize?: unknown } = {}) {
  await requireFinanceView();
  const currentMonth = getCurrentMonthToDatePeriod().key;
  const month = resolveFinanceMonth(params.month, currentMonth);
  const { page: requestedPage, pageSize } = parseAdminPage(params);

  const groups = await getFinanceMonthGroups(month, currentMonth);
  const { page, groups: pageGroups } = pageOwnerGroups(groups, requestedPage, pageSize);
  const downloadsByBooking: Record<string, BookingDownload[]> = await getBookingDownloads(
    pageGroups.flatMap((group) => group.bookings.map((booking) => booking.id))
  );

  return {
    month,
    monthOptions: financeMonthOptions(currentMonth).map((value) => ({ value, label: monthLabel(value) })),
    page,
    pageSize,
    ownerTotal: groups.length,
    groups: pageGroups,
    downloadsByBooking,
  };
}

export async function getFinanceBookingsCsv(params: { month?: unknown }) {
  await requireFinanceView();
  const currentMonth = getCurrentMonthToDatePeriod().key;
  const month = resolveFinanceMonth(params.month, currentMonth);
  const groups = await getFinanceMonthGroups(month, currentMonth);

  return {
    month,
    rows: groups.flatMap((group) => group.bookings.map((booking) => ({
      month,
      owner: group.ownerName,
      gstStatus: GST_STATUS_LABELS[group.gstStatus],
      monthlyDocument: group.documents.map((document) => document.label).join(" + ") || group.pendingLabel,
      bookingId: booking.bookingId,
      studio: booking.studioName,
      customer: booking.customerName,
      startDate: booking.startDate,
      startTime: booking.startTime,
      endTime: booking.endTime,
      amount: booking.amount,
      lifecycleStatus: booking.lifecycleStatus,
      paymentStatus: booking.paymentStatus,
    }))),
  };
}

export const getAdminBookingDetailAction = createAction(
  z.object({ reservationId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid booking ID") }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.view") },
  async ({ reservationId }): Promise<AdminBookingDetail> => {
    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
      select: {
        bookingId: true,
        createdAt: true,
        status: true,
        startDate: true,
        startTime: true,
        invoiceFlow: true,
        refundAmount: true,
        rejectReason: true,
        selectedAddons: true,
        pricingSnapshot: true,
        setIds: true,
        setPackageId: true,
        billingSnapshot: true,
        billingDetail: {
          select: { companyName: true, gstin: true, billingAddress: true },
        },
        listing: {
          select: {
            id: true,
            locationValue: true,
            propertyStateCode: true,
            hasSets: true,
          },
        },
        invoices: {
          where: { documentType: { in: CUSTOMER_DOCUMENT_TYPES } },
          orderBy: { createdAt: "asc" },
          select: { id: true, invoiceNumber: true, documentType: true, status: true, invoiceUrl: true, transactionId: true, transactionIds: true },
        },
        Transaction: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            purpose: true,
            status: true,
            amount: true,
            gstOwnedBy: true,
            cfTxnRef: true,
            paymentMethod: true,
            createdAt: true,
          },
        },
        paymentVouchers: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            voucherNumber: true,
            voucherType: true,
            status: true,
            amount: true,
            issuedAt: true,
            emailSentAt: true,
            emailError: true,
            retryCount: true,
            voucherUrl: true,
            user: { select: { name: true, email: true } },
          },
        },
      },
    });

    if (!reservation) throw new UserFacingError("Booking not found", 404);

    const [selectedSets, selectedPackage, recovery] = await Promise.all([
      reservation.setIds.length
        ? prisma.listingSet.findMany({
            where: { id: { in: reservation.setIds } },
            select: { id: true, name: true, price: true, description: true },
            orderBy: [{ position: "asc" }, { price: "asc" }],
          })
        : Promise.resolve([]),
      reservation.setPackageId
        ? prisma.package.findUnique({
            where: { id: reservation.setPackageId },
            select: {
              id: true,
              title: true,
              description: true,
              offeredPrice: true,
              durationHours: true,
              features: true,
            },
          })
        : Promise.resolve(null),
      prisma.studioRecovery.findUnique({ where: { reservationId }, select: { amount: true, recoveredAmount: true } }),
    ]);

    const transaction = reservation.Transaction.find((candidate) => candidate.purpose === "BASE_BOOKING");
    const payments = byPurpose(reservation.Transaction.filter((candidate) => candidate.status === "SUCCESS"));
    const billing = readBillingSnapshot(reservation.billingSnapshot) || reservation.billingDetail;
    const gstModel: AdminGstModel =
      transaction?.gstOwnedBy === "STUDIO"
        ? "GST_STUDIO_AGENT"
        : transaction?.gstOwnedBy === "ARKANET"
          ? "NON_GST_PRINCIPAL"
          : "UNKNOWN";

    return {
      createdAt: reservation.createdAt.toISOString(),
      gstModel,
      gstOwner: transaction?.gstOwnedBy,
      rejectReason: reservation.rejectReason,
      billingCompany: billing?.companyName,
      billingGstin: billing?.gstin,
      billingAddress: billing?.billingAddress,
      selectedAddons: reservation.selectedAddons,
      pricingSnapshot: reservation.pricingSnapshot,
      selectedSetIds: reservation.setIds,
      selectedSets,
      selectedPackage,
      listing: {
        id: reservation.listing.id,
        locationValue: reservation.listing.locationValue,
        propertyStateCode: reservation.listing.propertyStateCode,
        hasSets: reservation.listing.hasSets,
      },
      payments: payments.map((payment) => ({
        id: payment.id,
        label: PAYMENT_PURPOSE_LABELS[payment.purpose],
        amount: payment.amount,
        createdAt: payment.createdAt.toISOString(),
        paymentMethod: payment.paymentMethod,
        cfTxnRef: payment.cfTxnRef,
        invoices: reservation.invoices.filter((invoice) => invoiceCoveredTransactionIds(invoice).includes(payment.id)).map((invoice) => ({
          id: invoice.id,
          label: documentLabel(customerDocumentKind(invoice.documentType), invoice.transactionIds.length > 0 ? "BASE_BOOKING" : payment.purpose),
          invoiceNumber: invoice.invoiceNumber,
          status: invoice.status,
          url: invoice.invoiceUrl ? `/api/documents/invoices/${invoice.id}` : undefined,
        })),
      })),
      totalCollected: payments.reduce((sum, payment) => sum + payment.amount, 0),
      cancellationKinds: (["CUSTOMER", "STUDIO", "MISREPRESENTATION"] as const).filter((kind) => reservation.status !== "PENDING_APPROVAL" && canCancel(reservation, kind)),
      canRefund: isV2(reservation) && payments.length > 0,
      v2: isV2(reservation),
      refundAmount: reservation.refundAmount,
      recovery,
      vouchers: reservation.paymentVouchers.map((voucher) => ({
        id: voucher.id,
        voucherNumber: voucher.voucherNumber,
        voucherType: voucher.voucherType,
        status: voucher.status,
        recipientName: voucher.user.name || voucher.user.email || "Recipient",
        bookingId: reservation.bookingId,
        amount: voucher.amount,
        issuedAt: iso(voucher.issuedAt),
        emailSentAt: iso(voucher.emailSentAt),
        emailError: voucher.emailError,
        retryCount: voucher.retryCount,
        voucherUrl: voucher.voucherUrl ? `/api/documents/vouchers/${voucher.id}` : "",
        reservationMarkedForDeletion: false,
      })),
    };
  }
);

export const markPayoutPaidManuallyAction = createAction(
  z.object({
    transactionId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid transaction ID"),
    reference: z.string().trim().max(120).optional(),
  }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ transactionId, reference }, { user }) => {
    const result = await PayoutService.markPaidManually({ transactionId, adminId: user.id, reference });
    revalidatePath("/admin/dashboard/bookings");
    return result;
  }
);

export const retryAdminInvoiceEmailAction = createAction(
  z.object({ invoiceId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid invoice ID") }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ invoiceId }) => {
    const invoice = await InvoiceService.retryFailedInvoiceEmail(invoiceId);
    return { invoiceId: invoice.id, status: invoice.status };
  }
);

/** Generates a document that failed to generate (Failures tab), then emails it like the automatic flow would. */
export const retryDocumentGenerationAction = createAction(
  z.object({ kind: z.enum(["invoice", "voucher", "booking", "payment", "refund", "refundRefused"]), id: objectIdSchema }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ kind, id }, { user }) => {
    if (kind === "invoice") await InvoiceService.retryFailedInvoiceEmail(id);
    else if (kind === "refundRefused") await CancellationService.resendRefusedRefund(id, user.id);
    else if (kind === "voucher") await PaymentVoucherService.retryVoucherEmail(id);
    else if (kind === "refund") {
      if (!(await RefundService.retryRefundDocuments(id))) throw new UserFacingError("The refund's document couldn't be generated yet");
    } else if (kind === "booking") {
      const results = await InvoiceService.issueBookingEndInvoices(id);
      const failed = results.find((result) => !result.ok);
      if (results.length === 0 || failed) throw new UserFacingError(failed?.error || "No invoice can be issued yet. If a refund on this booking is still processing, the invoice follows once it's confirmed.");
    } else {
      const payment = await prisma.transaction.findUnique({ where: { id }, select: { purpose: true, metadata: true } });
      if (!payment) throw new UserFacingError("Payment not found", 404);
      await (isDamageCharge(payment) ? PaymentVoucherService.sendDamageReceiptForTransaction(id) : PaymentVoucherService.sendReceiptForTransaction(id));
    }
    revalidatePath("/admin/dashboard/bookings");
    return { kind, id };
  }
);

export const retryAdminVoucherEmailAction = createAction(
  z.object({ voucherId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid voucher ID") }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ voucherId }) => {
    const voucher = await PaymentVoucherService.retryVoucherEmail(voucherId);
    return { voucherId: voucher.id, status: voucher.status };
  }
);

export const createAdminOfflineBookingAction = createAction(
  createAdminOfflineBookingSchema,
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async (data, { user }) => {
    const result = await createOfflineBooking(data, user);
    revalidatePath("/admin/dashboard/bookings");
    revalidatePath("/dashboard/bookings");
    return result;
  }
);

export const getAdminStudiosForOfflineBookingAction = createAction(
  z.object({}),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async () => {
    return await getAdminStudiosForOfflineBooking();
  }
);

export const getAdminStudioForOfflineBookingAction = createAction(
  z.object({ listingId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid studio ID") }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ listingId }) => {
    const studio = await getAdminStudioForOfflineBooking(listingId);
    if (!studio) throw new UserFacingError("Studio not found", 404);
    return studio;
  }
);

const damageClaimIdSchema = z.object({ chargeId: objectIdSchema });

export const approveDamageClaimAction = createAction(
  damageClaimIdSchema,
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ chargeId }, { user }) => {
    const { id, status } = await PostBookingService.approveDamageClaim(chargeId, user.id);
    revalidatePath("/admin/dashboard/bookings");
    return { id, status };
  }
);

export const rejectDamageClaimAction = createAction(
  damageClaimIdSchema.extend({ reason: z.string().trim().min(5, "Give a short reason").max(500) }),
  { requireAuth: true, allowedRoles: rolesWith("bookings.manage") },
  async ({ chargeId, reason }, { user }) => {
    await PostBookingService.rejectDamageClaim(chargeId, user.id, reason);
    revalidatePath("/admin/dashboard/bookings");
    return { id: chargeId };
  }
);

const bookingManagers = { requireAuth: true, allowedRoles: rolesWith("bookings.manage") } as const;

export const getAdminCancellationQuoteAction = createAction(
  adminCancelBookingSchema,
  bookingManagers,
  async ({ reservationId, kind }, { user }) => await CancellationService.quote(reservationId, kind, { id: user.id, staff: true })
);

export const adminCancelBookingAction = createAction(
  adminCancelBookingSchema,
  bookingManagers,
  async ({ reservationId, kind, recoveryAmount, recoveryReason, ...manual }, { user }) => {
    const result = await CancellationService.cancel({
      reservationId,
      kind,
      actor: { id: user.id, staff: true },
      recovery: recoveryAmount ? { amount: recoveryAmount, reason: recoveryReason ?? "" } : undefined,
      manualRefund: manualRefundFrom(manual),
    });
    revalidatePath("/admin/dashboard/bookings");
    return result;
  }
);

export const getAdminRefundQuoteAction = createAction(
  z.object({ reservationId: objectIdSchema }),
  bookingManagers,
  async ({ reservationId }) => await CancellationService.refundQuote(reservationId)
);

export const adminRefundBookingAction = createAction(
  adminRefundBookingSchema,
  bookingManagers,
  async ({ reservationId, amount, reason, idempotencyKey, ...manual }, { user }) => {
    const result = await CancellationService.refund({ reservationId, amount, reason, actorId: user.id, idempotencyKey, manualRefund: manualRefundFrom(manual) });
    revalidatePath("/admin/dashboard/bookings");
    return result;
  }
);
