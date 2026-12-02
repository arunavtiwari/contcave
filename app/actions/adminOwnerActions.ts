"use server";

import { PaymentDetails, Prisma } from "@prisma/client";
import { z } from "zod";

import { createAction } from "@/lib/actions-utils";
import { requirePermission } from "@/lib/admin/guard";
import { parseAdminPage } from "@/lib/admin/pagination";
import { containsText } from "@/lib/db/textSearch";
import { UserFacingError } from "@/lib/errors";
import { annualReturnFiledAtFromDate, annualReturnFiledDate, isFinancialYear, setAnnualReturnFiledAt } from "@/lib/invoice/annualReturn";
import { isValidGstin, normalizeGstin } from "@/lib/invoice/gstin";
import { listingShareLink } from "@/lib/listing/preview";
import { decryptPaymentDetailsInternal } from "@/lib/payment-details";
import { TURNOVER_ABOVE_5CR_FIELD, withoutMaskedFields } from "@/lib/payout/paymentForm";
import { savePaymentDetails } from "@/lib/payout/savePaymentDetails";
import prisma from "@/lib/prismadb";
import { encryptionService } from "@/lib/security/encryption";
import { rolesWith } from "@/lib/user/permissions";
import { UserService } from "@/lib/user/service";
import { userUpdateSchema } from "@/schemas/user";
import { UserRole } from "@/types/user";

export type AdminOwnerTab = "all" | "verified" | "pending" | "withListings" | "gstRegistered";

interface AdminOwnerListingSummary {
  id: string;
  title: string;
  status: string;
  active: boolean;
  price: number;
  locationValue: string;
  category: string;
}

export interface AdminOwnerRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  profileImage: string | null;
  createdAt: string;

  isVerified: boolean;
  verificationStage: number;
  phoneVerified: boolean;
  emailVerified: boolean;
  aadhaarVerified: boolean;
  aadhaarLast4: string | null;
  bankVerified: boolean;
  bankVerifiedName: string | null;
  verifiedVia: string[];
  verifiedAt: string | null;

  hasPaymentDetails: boolean;
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  ifscCode: string;
  gstin: string;
  companyName: string;
  companyAddress: string;
  cashfreeVendorId: string;

  listingsCount: number;
  activeListingsCount: number;
  listings: AdminOwnerListingSummary[];
  totalBookingsCount: number;
  completedBookingsCount: number;
  totalRevenue: number;
  googleCalendarConnected: boolean;
}

interface AdminOwnersSummary {
  totalOwners: number;
  verifiedOwners: number;
  pendingOwners: number;
  activeStudios: number;
  totalBookings: number;
  totalRevenue: number;
}

export interface AdminOwnersPageData {
  owners: AdminOwnerRow[];
  total: number;
  page: number;
  pageSize: number;
  activeTab: AdminOwnerTab;
  tabCounts: Record<AdminOwnerTab, number>;
  summary: AdminOwnersSummary;
}

const maskAccountNumber = (acc?: string | null) => (acc?.trim() ? encryptionService.mask(acc.trim(), 4) : "-");

const EARNING_RESERVATION_STATUSES = ["CONFIRMED", "CHECKED_IN", "COMPLETED"] as const;

const NOT_ARCHIVED: Prisma.ListingWhereInput = {
  OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
};

const VERIFIED_OWNER_WHERE: Prisma.UserWhereInput = {
  OR: [{ is_verified: true }, { verification_stage: { gte: 3 } }],
};

const PENDING_OWNER_WHERE: Prisma.UserWhereInput = {
  is_verified: false,
  verification_stage: { lt: 3 },
};

const GST_REGISTERED_WHERE: Prisma.UserWhereInput = {
  paymentDetails: { is: { AND: [{ gstin: { not: null } }, { gstin: { not: "" } }] } },
};

type ListingFacets = {
  ownerIdsWithAnyListing: string[];
  ownerIdsWithLiveListing: string[];
  activeStudioCount: number;
};

function readRawObjectId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "$oid" in value) {
    const oid = (value as { $oid?: unknown }).$oid;
    return typeof oid === "string" ? oid : null;
  }
  return null;
}

async function getListingFacets(): Promise<ListingFacets> {
  const notArchived = { $or: [{ archivedAt: null }, { archivedAt: { $exists: false } }] };

  const result = (await prisma.listing.aggregateRaw({
    pipeline: [
      {
        $facet: {
          anyListing: [{ $group: { _id: "$userId" } }],
          liveListing: [{ $match: notArchived }, { $group: { _id: "$userId" } }],
          activeStudios: [
            { $match: { ...notArchived, active: true, status: "VERIFIED" } },
            { $count: "total" },
          ],
        },
      },
    ] as unknown as Prisma.InputJsonValue[],
  })) as unknown as Array<{
    anyListing?: Array<{ _id?: unknown }>;
    liveListing?: Array<{ _id?: unknown }>;
    activeStudios?: Array<{ total?: number }>;
  }>;

  const facet = result[0] || {};
  const toIds = (rows?: Array<{ _id?: unknown }>) =>
    (rows || [])
      .map((row) => readRawObjectId(row._id))
      .filter((id): id is string => Boolean(id));

  return {
    ownerIdsWithAnyListing: toIds(facet.anyListing),
    ownerIdsWithLiveListing: toIds(facet.liveListing),
    activeStudioCount: facet.activeStudios?.[0]?.total ?? 0,
  };
}

async function findOwnerIdsByGstin(query: string): Promise<string[]> {
  const rows = await prisma.paymentDetails.findMany({
    where: { AND: [{ gstin: { not: null } }, { gstin: { not: "" } }] },
    select: { userId: true, gstin: true, gstinIV: true },
  });

  const needle = query.toLowerCase();
  const matches: string[] = [];

  for (const row of rows) {
    try {
      const decrypted = decryptPaymentDetailsInternal(row as unknown as PaymentDetails);
      if (decrypted?.gstin?.toLowerCase().includes(needle)) matches.push(row.userId);
    } catch {
    }
  }

  return matches;
}

type ReservationStat = {
  listingId: string;
  status: string | null;
  count: number;
  revenue: number;
};

async function getReservationStatsByListing(listingIds: string[]): Promise<ReservationStat[]> {
  if (listingIds.length === 0) return [];

  const result = (await prisma.reservation.aggregateRaw({
    pipeline: [
      {
        $match: {
          listingId: { $in: listingIds.map((id) => ({ $oid: id })) },
          markedForDeletion: { $ne: true },
        },
      },
      {
        $group: {
          _id: { listingId: "$listingId", status: "$status" },
          count: { $sum: 1 },
          revenue: { $sum: "$totalPrice" },
        },
      },
    ] as unknown as Prisma.InputJsonValue[],
  })) as unknown as Array<{
    _id?: { listingId?: unknown; status?: unknown };
    count?: number;
    revenue?: number;
  }>;

  return result.reduce<ReservationStat[]>((stats, row) => {
    const listingId = readRawObjectId(row._id?.listingId);
    if (listingId) {
      stats.push({
        listingId,
        status: typeof row._id?.status === "string" ? row._id.status : null,
        count: row.count ?? 0,
        revenue: row.revenue ?? 0,
      });
    }
    return stats;
  }, []);
}

export async function getAdminOwnersOperations(params: {
  tab?: AdminOwnerTab;
  page?: unknown;
  pageSize?: unknown;
  search?: string;
}): Promise<AdminOwnersPageData> {
  await requirePermission("owners.manage");

  const tab = params.tab || "all";
  const { page, pageSize } = parseAdminPage(params);
  const search = params.search?.trim() || "";

  const facets = await getListingFacets();

  const baseWhere: Prisma.UserWhereInput = {
    markedForDeletion: false,
    OR: [
      { role: UserRole.OWNER },
      { id: { in: facets.ownerIdsWithAnyListing } },
    ],
  };

  const tabWhere: Record<AdminOwnerTab, Prisma.UserWhereInput> = {
    all: {},
    verified: VERIFIED_OWNER_WHERE,
    pending: PENDING_OWNER_WHERE,
    withListings: { id: { in: facets.ownerIdsWithLiveListing } },
    gstRegistered: GST_REGISTERED_WHERE,
  };

  let searchWhere: Prisma.UserWhereInput | null = null;
  if (search) {
    const insensitive = containsText(search);
    const [listingMatches, gstinOwnerIds] = await Promise.all([
      prisma.listing.findMany({
        where: { title: insensitive, ...NOT_ARCHIVED },
        select: { userId: true },
      }),
      findOwnerIdsByGstin(search),
    ]);

    searchWhere = {
      OR: [
        { name: insensitive },
        { email: insensitive },
        { phone: insensitive },
        { location: insensitive },
        { id: { in: [...new Set([...listingMatches.map((l) => l.userId), ...gstinOwnerIds])] } },
      ],
    };
  }

  const where: Prisma.UserWhereInput = {
    AND: [baseWhere, tabWhere[tab], ...(searchWhere ? [searchWhere] : [])],
  };

  const earningReservationWhere = {
    markedForDeletion: false,
    status: { in: [...EARNING_RESERVATION_STATUSES] },
    listing: { is: NOT_ARCHIVED },
  };

  const [
    pageUsers,
    total,
    totalOwners,
    verifiedOwners,
    withListingsCount,
    gstRegisteredCount,
    earningReservations,
  ] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        location: true,
        profileImage: true,
        image: true,
        createdAt: true,
        is_verified: true,
        verification_stage: true,
        phone_verified: true,
        email_verified: true,
        aadhaar_verified: true,
        aadhaar_last4: true,
        bank_verified: true,
        bank_verified_name: true,
        verified_via: true,
        verified_at: true,
        googleCalendarConnected: true,
        paymentDetails: true,
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
    prisma.user.count({ where: baseWhere }),
    prisma.user.count({ where: { AND: [baseWhere, VERIFIED_OWNER_WHERE] } }),
    prisma.user.count({ where: { AND: [baseWhere, tabWhere.withListings] } }),
    prisma.user.count({ where: { AND: [baseWhere, GST_REGISTERED_WHERE] } }),
    prisma.reservation.aggregate({
      where: earningReservationWhere,
      _count: { _all: true },
      _sum: { totalPrice: true },
    }),
  ]);

  const pageOwnerIds = pageUsers.map((user) => user.id);
  const pageListings = pageOwnerIds.length
    ? await prisma.listing.findMany({
        where: { userId: { in: pageOwnerIds }, ...NOT_ARCHIVED },
        select: {
          id: true,
          userId: true,
          title: true,
          status: true,
          active: true,
          price: true,
          locationValue: true,
          category: true,
        },
      })
    : [];

  const pageListingIds = pageListings.map((listing) => listing.id);
  const reservationStats = await getReservationStatsByListing(pageListingIds);

  const listingsByOwner = new Map<string, typeof pageListings>();
  for (const listing of pageListings) {
    const bucket = listingsByOwner.get(listing.userId);
    if (bucket) bucket.push(listing);
    else listingsByOwner.set(listing.userId, [listing]);
  }

  const ownerByListing = new Map(pageListings.map((listing) => [listing.id, listing.userId]));
  const metricsByOwner = new Map<string, { bookings: number; completed: number; revenue: number }>();
  for (const stat of reservationStats) {
    const ownerId = ownerByListing.get(stat.listingId);
    if (!ownerId) continue;

    const metrics = metricsByOwner.get(ownerId) || { bookings: 0, completed: 0, revenue: 0 };
    metrics.bookings += stat.count;
    if (stat.status && (EARNING_RESERVATION_STATUSES as readonly string[]).includes(stat.status)) {
      metrics.completed += stat.count;
      metrics.revenue += stat.revenue;
    }
    metricsByOwner.set(ownerId, metrics);
  }

  const owners: AdminOwnerRow[] = pageUsers.map((user) => {
    let decryptedGstin = "";
    let decryptedBankName = "";
    let decryptedAccountHolder = "";
    let decryptedAccountNumber = "";
    let decryptedIfsc = "";
    let decryptedCompanyName = "";
    let decryptedCompanyAddress = "";
    let decryptedVendorId = "";

    if (user.paymentDetails) {
      try {
        const decrypted = decryptPaymentDetailsInternal(user.paymentDetails as PaymentDetails);
        if (decrypted) {
          decryptedGstin = decrypted.gstin || "";
          decryptedBankName = decrypted.bankName || "";
          decryptedAccountHolder = decrypted.accountHolderName || "";
          decryptedAccountNumber = decrypted.accountNumber || "";
          decryptedIfsc = decrypted.ifscCode || "";
          decryptedCompanyName = decrypted.companyName || "";
          decryptedCompanyAddress = decrypted.companyAddress || "";
          decryptedVendorId = decrypted.cashfreeVendorId || "";
        }
      } catch {
      }
    }

    const ownerListings = listingsByOwner.get(user.id) || [];
    const metrics = metricsByOwner.get(user.id) || { bookings: 0, completed: 0, revenue: 0 };

    return {
      id: user.id,
      name: user.name || "Unnamed Host",
      email: user.email || "",
      phone: user.phone || "",
      location: user.location || "",
      profileImage: user.profileImage || user.image || null,
      createdAt: user.createdAt.toISOString(),

      isVerified: Boolean(user.is_verified || user.verification_stage >= 3),
      verificationStage: user.verification_stage,
      phoneVerified: Boolean(user.phone_verified),
      emailVerified: Boolean(user.email_verified),
      aadhaarVerified: Boolean(user.aadhaar_verified),
      aadhaarLast4: user.aadhaar_last4 || null,
      bankVerified: Boolean(user.bank_verified),
      bankVerifiedName: user.bank_verified_name || null,
      verifiedVia: user.verified_via || [],
      verifiedAt: user.verified_at ? user.verified_at.toISOString() : null,

      hasPaymentDetails: Boolean(user.paymentDetails),
      bankName: decryptedBankName,
      accountHolderName: decryptedAccountHolder,
      accountNumberMasked: maskAccountNumber(decryptedAccountNumber),
      ifscCode: decryptedIfsc,
      gstin: decryptedGstin,
      companyName: decryptedCompanyName,
      companyAddress: decryptedCompanyAddress,
      cashfreeVendorId: decryptedVendorId,

      listingsCount: ownerListings.length,
      activeListingsCount: ownerListings.filter((l) => l.active && l.status === "VERIFIED").length,
      listings: ownerListings.map((l) => ({
        id: l.id,
        title: l.title,
        status: l.status,
        active: Boolean(l.active),
        price: l.price || 0,
        locationValue: l.locationValue,
        category: l.category,
      })),
      totalBookingsCount: metrics.bookings,
      completedBookingsCount: metrics.completed,
      totalRevenue: metrics.revenue,
      googleCalendarConnected: Boolean(user.googleCalendarConnected),
    };
  });

  const tabCounts: Record<AdminOwnerTab, number> = {
    all: totalOwners,
    verified: verifiedOwners,
    pending: totalOwners - verifiedOwners,
    withListings: withListingsCount,
    gstRegistered: gstRegisteredCount,
  };

  const summary: AdminOwnersSummary = {
    totalOwners,
    verifiedOwners,
    pendingOwners: totalOwners - verifiedOwners,
    activeStudios: facets.activeStudioCount,
    totalBookings: earningReservations._count._all,
    totalRevenue: earningReservations._sum.totalPrice || 0,
  };

  return {
    owners,
    total,
    page,
    pageSize,
    activeTab: tab,
    tabCounts,
    summary,
  };
}

const ownerIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid owner ID");

async function findOwner(ownerId: string) {
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      email_verified: true,
      phone_verified: true,
      aadhaar_verified: true,
      bank_verified: true,
      markedForDeletion: true,
      _count: { select: { listings: true } },
    },
  });
  const isListedOwner = owner && (owner.role === UserRole.OWNER || owner._count.listings > 0);
  if (!owner?.email || owner.markedForDeletion || !isListedOwner) throw new UserFacingError("Space owner not found", 404);
  return owner;
}

const auditOwnerEdit = (actorId: string, ownerId: string, action: string, fields: string[]) =>
  prisma.auditLog.create({ data: { userId: actorId, action, resource: "User", resourceId: ownerId, metadata: { fields } } });

export const updateOwnerContactAction = createAction(
  userUpdateSchema.pick({ name: true, phone: true, location: true }).extend({ ownerId: ownerIdSchema }),
  { requireAuth: true, allowedRoles: rolesWith("owners.manage") },
  async ({ ownerId, ...fields }, { user }) => {
    const owner = await findOwner(ownerId);
    await UserService.updateProfile(owner.email!, fields);
    await auditOwnerEdit(user.id, ownerId, "OWNER_CONTACT_UPDATED", Object.keys(fields));
    return { saved: true };
  }
);

export const updateOwnerPaymentDetailsAction = createAction(
  z.object({
    ownerId: ownerIdSchema,
    fields: z.record(z.string().max(40), z.string().max(600)),
    turnoverAbove5Cr: z.boolean().optional(),
  }),
  { requireAuth: true, allowedRoles: rolesWith("owners.manage") },
  async ({ ownerId, fields, turnoverAbove5Cr }, { user }) => {
    const owner = await findOwner(ownerId);
    const saved = await savePaymentDetails(owner, fields);
    if (turnoverAbove5Cr !== undefined) {
      await prisma.paymentDetails.update({ where: { userId: ownerId }, data: { turnoverAbove5Cr } });
    }
    const changed = Object.keys(withoutMaskedFields(fields));
    await auditOwnerEdit(user.id, ownerId, "OWNER_PAYOUT_DETAILS_UPDATED", turnoverAbove5Cr === undefined ? changed : [...changed, TURNOVER_ABOVE_5CR_FIELD]);
    return { message: saved.message };
  }
);

export const getAdminOwnerDetailAction = createAction(
  z.object({ ownerId: ownerIdSchema }),
  { requireAuth: true, allowedRoles: rolesWith("owners.manage") },
  async ({ ownerId }) => {
    const owner = await prisma.user.findUnique({
      where: { id: ownerId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        location: true,
        profileImage: true,
        image: true,
        createdAt: true,
        is_verified: true,
        verification_stage: true,
        phone_verified: true,
        email_verified: true,
        aadhaar_verified: true,
        aadhaar_last4: true,
        bank_verified: true,
        bank_verified_name: true,
        googleCalendarConnected: true,
        paymentDetails: true,
        listings: {
          where: NOT_ARCHIVED,
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            active: true,
            listingType: true,
            price: true,
            locationValue: true,
            category: true,
            carpetArea: true,
            _count: { select: { packages: true } },
            reservations: {
              where: { markedForDeletion: false },
              take: 10,
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                bookingId: true,
                startDate: true,
                startTime: true,
                endTime: true,
                totalPrice: true,
                status: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    if (!owner) throw new Error("Space owner not found");

    let decryptedPayment: ReturnType<typeof decryptPaymentDetailsInternal> | null = null;
    if (owner.paymentDetails) {
      try {
        decryptedPayment = decryptPaymentDetailsInternal(owner.paymentDetails as PaymentDetails);
      } catch {
        decryptedPayment = null;
      }
    }

    return {
      id: owner.id,
      name: owner.name || "Unnamed Host",
      email: owner.email || "",
      phone: owner.phone || "",
      location: owner.location || "",
      profileImage: owner.profileImage || owner.image || null,
      createdAt: owner.createdAt.toISOString(),
      isVerified: Boolean(owner.is_verified || owner.verification_stage >= 3),
      verificationStage: owner.verification_stage,
      phoneVerified: Boolean(owner.phone_verified),
      emailVerified: Boolean(owner.email_verified),
      aadhaarVerified: Boolean(owner.aadhaar_verified),
      aadhaarLast4: owner.aadhaar_last4 || null,
      bankVerified: Boolean(owner.bank_verified),
      bankVerifiedName: owner.bank_verified_name || null,
      googleCalendarConnected: Boolean(owner.googleCalendarConnected),
      paymentDetails: decryptedPayment
        ? {
            bankName: decryptedPayment.bankName || "",
            accountHolderName: decryptedPayment.accountHolderName || "",
            accountNumberMasked: maskAccountNumber(decryptedPayment.accountNumber),
            ifscCode: decryptedPayment.ifscCode || "",
            gstin: decryptedPayment.gstin || "",
            pan: decryptedPayment.pan || "",
            companyName: decryptedPayment.companyName || "",
            companyAddress: decryptedPayment.companyAddress || "",
            turnoverAbove5Cr: Boolean(owner.paymentDetails?.turnoverAbove5Cr),
            cashfreeVendorId: decryptedPayment.cashfreeVendorId || "",
          }
        : null,
      listings: owner.listings.map((l) => ({
        id: l.id,
        title: l.title,
        status: l.status,
        active: Boolean(l.active),
        price: l.price || 0,
        locationValue: l.locationValue,
        category: l.category,
        carpetArea: l.carpetArea || null,
        packagesCount: l._count.packages,
        share: listingShareLink(l),
        reservations: l.reservations.map((r) => ({
          id: r.id,
          bookingId: r.bookingId,
          startDate: r.startDate.toISOString(),
          startTime: r.startTime,
          endTime: r.endTime,
          totalPrice: r.totalPrice,
          status: r.status,
          createdAt: r.createdAt.toISOString(),
        })),
      })),
    };
  }
);

type AnnualReturnRow = { gstin: string; financialYear: string; filedAt: string | null };

const annualReturnDates = (filings: Array<{ gstin: string; financialYear: string; filedAt: Date }>): AnnualReturnRow[] =>
  filings.map((filed) => ({ gstin: filed.gstin, financialYear: filed.financialYear, filedAt: annualReturnFiledDate(filed.filedAt) }));

export const getOwnerAnnualReturnDatesAction = createAction(
  z.object({ ownerId: ownerIdSchema }),
  { requireAuth: true, allowedRoles: rolesWith("owners.manage") },
  async ({ ownerId }): Promise<AnnualReturnRow[]> => {
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { gstAnnualReturns: true } });
    if (!owner) throw new UserFacingError("Space owner not found", 404);
    return annualReturnDates(owner.gstAnnualReturns);
  }
);

export const setOwnerAnnualReturnDateAction = createAction(
  z.object({
    ownerId: ownerIdSchema,
    gstin: z.string().transform(normalizeGstin).refine(isValidGstin, "Enter a valid GSTIN"),
    financialYear: z.string().refine(isFinancialYear, "Financial year must look like 2026-27"),
    filedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Filing date must be YYYY-MM-DD").nullable(),
  }),
  { requireAuth: true, allowedRoles: rolesWith("owners.manage") },
  async ({ ownerId, gstin, financialYear, filedAt }, { user }): Promise<AnnualReturnRow[]> => {
    await findOwner(ownerId);
    const filedInstant = filedAt ? annualReturnFiledAtFromDate(filedAt) : null;
    if (filedInstant && filedInstant.getTime() > annualReturnFiledAtFromDate(annualReturnFiledDate(new Date())).getTime()) {
      throw new UserFacingError("The filing date can't be in the future");
    }
    let filings: Awaited<ReturnType<typeof setAnnualReturnFiledAt>>;
    try {
      filings = await setAnnualReturnFiledAt(ownerId, gstin, financialYear, filedInstant);
    } catch (error) {
      throw new UserFacingError(error instanceof Error ? error.message : "The filing date couldn't be saved");
    }
    await prisma.auditLog.create({
      data: { userId: user.id, action: "OWNER_ANNUAL_RETURN_DATE_SET", resource: "User", resourceId: ownerId, metadata: { gstin, financialYear, filedAt } },
    });
    return annualReturnDates(filings);
  }
);
