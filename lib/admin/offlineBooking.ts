import "server-only";

import { PaymentDetails, Prisma } from "@prisma/client";

import { isValidGstStateCode } from "@/constants/gstStateCodes";
import { checkSlotNotBooked } from "@/lib/availability";
import { STUDIO_ALREADY_BOOKED } from "@/lib/booking/dayAvailability";
import { offlinePlaceholderEmail } from "@/lib/email/placeholder";
import { UserFacingError } from "@/lib/errors";
import { financialYearStart } from "@/lib/invoice/financialYear";
import { invoiceFlowStamp, isV2, v2SellerGstinProblem } from "@/lib/invoice/flow";
import { NOT_ARCHIVED } from "@/lib/listing/archived";
import { decryptOwnerGstProfile, decryptOwnerPaymentDetails, ownerGstSelect } from "@/lib/payment-details";
import { voucherKey } from "@/lib/payment-voucher/service";
import { computePayoutBreakdown, panFromGstin, type PayoutBreakdown, principalBreakdown, transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { STANDARD_COMMISSION } from "@/lib/payout/commission";
import { type FyTdsPosition } from "@/lib/payout/fyGross";
import { panFyTdsPosition, transactionPayoutFields } from "@/lib/payout/transactionPayout";
import { type GstOwner, gstOwnerFor } from "@/lib/payout/utils";
import { addGst } from "@/lib/pricing";
import prisma from "@/lib/prismadb";
import { ReservationService } from "@/lib/reservation/service";
import { isReservationSlotUniqueConflict, reservationSlotRows } from "@/lib/reservation/slots";
import { generateBookingId } from "@/lib/utils";
import { CreateAdminOfflineBookingInput, offlineBookingNeedsRecipientAddress } from "@/schemas/offlineBooking";
import { SafeUser, UserRole } from "@/types/user";

interface AdminStudioSetOption {
  id: string;
  name: string;
  price: number;
  position: number;
}

interface AdminStudioPackageOption {
  id: string;
  title: string;
  durationHours: number;
  offeredPrice: number;
  originalPrice?: number;
  eligibleSetIds?: string[];
  requiredSetCount?: number | null;
  fixedAddOn?: number | null;
}

/** What the studio dropdown renders. Cheap to load for every studio on the platform. */
export interface AdminStudioSummary {
  id: string;
  title: string;
  hostName: string;
  address: string;
}

export interface AdminStudioOption {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  hostEmail: string;
  hostPhone: string;
  hostIsVerified: boolean;
  hostBankVerified: boolean;
  hostBankVerifiedName?: string;
  bankAccountLast4?: string;
  bankIfsc?: string;
  address: string;
  propertyStateCode: string | null;
  price: number;
  gstin: string;
  gstOwner: GstOwner;
  hasSets: boolean;
  setsHaveSamePrice: boolean;
  unifiedSetPrice: number | null;
  additionalSetPricingType: "FIXED" | "HOURLY" | null;
  sets: AdminStudioSetOption[];
  packages: AdminStudioPackageOption[];
  /** Ex-GST value booked through ContCave for this studio's owner so far this FY (TDS thresholds). */
  ownerFyGrossSoFar: number;
  /** The part of it that has borne no TDS (V2 GST studios), due once an individual owner passes the yearly limit. */
  ownerFyUntaxedSoFar: number;
  /** A booking created now follows the V2 flow: its payout is computed by the server, not set in the form. */
  isV2: boolean;
}

export interface OfflineBookingCreationResult {
  bookingId: string;
  reservationId: string;
  /** The confirmation email with the receipt voucher reached the customer. */
  emailSent: boolean;
  whatsappSent: boolean;
  /** False when no customer email was given: staff download or share the receipt voucher, and the invoice comes when the booking ends. */
  customerEmailProvided: boolean;
  customerPhoneProvided: boolean;
  payoutBreakdown: PayoutBreakdown;
}

/** The studio address shown in the selector, preferring the geocoded display name. */
function studioAddress(listing: { actualLocation: unknown; locationValue: string | null }): string {
  const actual = listing.actualLocation as Record<string, unknown> | null;
  return typeof actual?.display_name === "string"
    ? actual.display_name
    : listing.locationValue || "Studio Address";
}


/**
 * Labels for the studio dropdown. Deliberately scalar-only: no sets, no packages, no host
 * payment details. Loading the full option for every studio meant three PBKDF2 key
 * derivations per listing (see `encryptionService`) before the dialog could be used at all,
 * for data belonging to studios the admin was never going to pick.
 *
 * Every non-archived studio is listed, including unverified ones — an admin may well be
 * recording a booking for a space that is not live yet. The dialog shows the selected
 * studio's verification and bank state so that is a visible, deliberate choice.
 */
export async function getAdminStudiosForOfflineBooking(): Promise<AdminStudioSummary[]> {
  const listings = await prisma.listing.findMany({
    where: NOT_ARCHIVED,
    select: {
      id: true,
      title: true,
      locationValue: true,
      actualLocation: true,
      user: { select: { name: true } },
    },
    orderBy: { title: "asc" },
  });

  return listings.map((l) => ({
    id: l.id,
    title: l.title,
    hostName: l.user?.name || "Host",
    address: studioAddress(l),
  }));
}

/**
 * The full option for the one studio an admin picked — sets, packages, host contact and
 * the decrypted bank/GSTIN details used to pre-fill the booking.
 */
export async function getAdminStudioForOfflineBooking(
  listingId: string
): Promise<AdminStudioOption | null> {
  const l = await prisma.listing.findFirst({
    where: { id: listingId, ...NOT_ARCHIVED },
    select: {
      id: true,
      title: true,
      locationValue: true,
      actualLocation: true,
      propertyStateCode: true,
      price: true,
      hasSets: true,
      setsHaveSamePrice: true,
      unifiedSetPrice: true,
      additionalSetPricingType: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          is_verified: true,
          bank_verified: true,
          bank_verified_name: true,
          // Each encrypted field costs its own PBKDF2 key derivation to read, so only
          // the three this dialog actually displays are loaded.
          paymentDetails: {
            select: {
              companyName: true,
              accountNumber: true,
              accountNumberIV: true,
              ifscCode: true,
              ifscCodeIV: true,
              gstin: true,
              gstinIV: true,
            },
          },
        },
      },
      sets: {
        select: { id: true, name: true, price: true, position: true },
        orderBy: { position: "asc" },
      },
      packages: {
        where: { isActive: true },
        select: {
          id: true,
          title: true,
          durationHours: true,
          offeredPrice: true,
          originalPrice: true,
          eligibleSetIds: true,
          requiredSetCount: true,
          fixedAddOn: true,
        },
      },
    },
  });

  if (!l) return null;

  const payment = decryptOwnerPaymentDetails(l.user?.paymentDetails as PaymentDetails | null);
  const flowStamp = invoiceFlowStamp({ gstOwnedBy: gstOwnerFor(payment), profile: payment, ownerName: l.user?.name });
  const ownerFy = await offlineFyPosition(l.user?.id || "", flowStamp).catch(() => ({ gross: 0, untaxed: 0 }));
  const decryptedGstin = payment?.gstin || "";
  const bankIfsc = payment?.ifscCode || "";
  const bankAccountLast4 = payment?.accountNumber ? payment.accountNumber.slice(-4) : "";

  return {
    id: l.id,
    title: l.title,
    hostId: l.user?.id || "",
    hostName: l.user?.name || "Host",
    hostEmail: l.user?.email || "",
    hostPhone: l.user?.phone || "",
    hostIsVerified: Boolean(l.user?.is_verified),
    hostBankVerified: Boolean(l.user?.bank_verified),
    hostBankVerifiedName: l.user?.bank_verified_name || undefined,
    bankAccountLast4: bankAccountLast4 || undefined,
    bankIfsc: bankIfsc || undefined,
    address: studioAddress(l),
    propertyStateCode: l.propertyStateCode ?? null,
    price: l.price || 0,
    gstin: decryptedGstin,
    gstOwner: gstOwnerFor(payment),
    hasSets: Boolean(l.hasSets),
    setsHaveSamePrice: Boolean(l.setsHaveSamePrice),
    unifiedSetPrice: l.unifiedSetPrice ?? null,
    additionalSetPricingType: (l.additionalSetPricingType as "FIXED" | "HOURLY" | null) || null,
    sets: (l.sets || []).map((s) => ({
      id: s.id,
      name: s.name,
      price: s.price,
      position: s.position,
    })),
    packages: (l.packages || []).map((pkg) => ({
      id: pkg.id,
      title: pkg.title,
      durationHours: pkg.durationHours,
      offeredPrice: pkg.offeredPrice,
      originalPrice: pkg.originalPrice,
      eligibleSetIds: pkg.eligibleSetIds,
      requiredSetCount: pkg.requiredSetCount,
      fixedAddOn: pkg.fixedAddOn,
    })),
    ownerFyGrossSoFar: ownerFy.gross,
    ownerFyUntaxedSoFar: ownerFy.untaxed,
    isV2: isV2(flowStamp),
  };
}

type FlowStamp = ReturnType<typeof invoiceFlowStamp>;

/** The seller's PAN when a new booking follows the V2 flow with a GST studio as seller; its TDS year total is then tracked per PAN. */
const v2StudioPan = (stamp: FlowStamp) => (isV2(stamp) && stamp.sellerType === "STUDIO" ? panFromGstin(stamp.sellerGstin) : null);

/** Ex-GST value booked before now in the financial year, for the TDS thresholds: per PAN for V2 GST studios (shared with online payouts), per owner otherwise. */
async function offlineFyPosition(ownerId: string, stamp: FlowStamp): Promise<FyTdsPosition> {
  const pan = v2StudioPan(stamp);
  if (pan) return panFyTdsPosition(prisma, pan, ownerId, { id: "", createdAt: new Date() });
  return { gross: await getOwnerFyGrossSoFar(ownerId), untaxed: 0 };
}

/**
 * Ex-GST value of paid bookings (and extensions) at this owner's studios since 1 April. Used for
 * the TDS thresholds, which are per studio owner, not per listing. Amounts are stored GST-inclusive.
 */
async function getOwnerFyGrossSoFar(ownerId: string): Promise<number> {
  if (!ownerId) return 0;
  const listings = await prisma.listing.findMany({ where: { userId: ownerId }, select: { id: true } });
  if (listings.length === 0) return 0;
  const sum = await prisma.transaction.aggregate({
    _sum: { amount: true },
    where: {
      listingId: { in: listings.map((l) => l.id) },
      status: "SUCCESS",
      purpose: { in: ["BASE_BOOKING", "EXTENSION"] },
      createdAt: { gte: financialYearStart() },
    },
  });
  return Math.round(((sum._sum.amount ?? 0) / 1.18) * 100) / 100;
}

/**
 * Pre-V2 offline bookings, unchanged: the admin's commission and payout model, the payout recorded as ₹0 / done so the
 * automatic split never touches it, and the breakdown kept as the record of what the studio is owed.
 */
async function legacyOfflinePayout(data: CreateAdminOfflineBookingInput, context: {
  ownerPayment: ReturnType<typeof decryptOwnerGstProfile>;
  propertyStateCode: string;
  flowStamp: FlowStamp;
  ownerId: string;
}) {
  const studioGstin = context.ownerPayment?.gstin?.trim().toUpperCase() || data.studioGst?.trim().toUpperCase() || null;
  const payoutBreakdown = computePayoutBreakdown({
    baseValue: data.price,
    studioGstin,
    propertyStateCode: context.propertyStateCode,
    nonGstModel: data.nonGstModel,
    studioPan: data.studioPan,
    studioHasNoPan: data.studioHasNoPan,
    fyGrossSoFar: (await offlineFyPosition(context.ownerId, context.flowStamp)).gross,
    commissionPct: data.commissionPercent / 100,
    customStudioPrice: data.customStudioPrice,
  });
  if (payoutBreakdown.blockedReason) {
    throw new UserFacingError(payoutBreakdown.blockedReason);
  }
  return {
    payoutBreakdown,
    transaction: { payoutDoneAt: new Date(), payoutSplitAt: new Date(), payoutAmountToOwner: 0, payoutPercentToOwner: 0 },
    metadata: { payoutBreakdown },
  };
}

/**
 * V2 offline bookings are paid out exactly like online ones (`transactionPayoutFields`): a GST
 * studio pays 12% commission, GST on it, TCS and TDS per PAN; a non-GST studio gets its 88% share with no TDS until the
 * CA answers. The admin form's commission, payout model, PAN and custom price are not used. The payout is recorded on
 * the payment and paid by hand once the booking ends (`PayoutService.markPaidManually`), so until then the booking can
 * be cancelled and refunded like any other.
 */
async function v2OfflinePayout(params: { flowStamp: FlowStamp; ownerId: string; propertyStateCode: string; amount: number; gstOwnedBy: GstOwner; paidAt: Date }) {
  const { metadata, ...transaction } = await transactionPayoutFields(prisma, {
    reservation: {
      invoiceFlow: params.flowStamp.invoiceFlow,
      sellerType: params.flowStamp.sellerType,
      sellerGstin: params.flowStamp.sellerGstin ?? null,
      listing: { userId: params.ownerId, propertyStateCode: params.propertyStateCode },
    },
    transaction: {
      id: "",
      createdAt: params.paidAt,
      amount: params.amount,
      baseAmountBeforeGst: null,
      purpose: "BASE_BOOKING",
      metadata: null,
      gstOwnedBy: params.gstOwnedBy,
      payoutAmountToOwner: null,
      refundedAmount: null,
    },
    legacyGstOwner: () => params.gstOwnedBy,
  });
  const stored = transactionPayoutBreakdown(metadata);
  const payoutBreakdown = stored ?? principalBreakdown({
    baseValue: transaction.baseAmountBeforeGst,
    collected: params.amount,
    commissionBase: transaction.baseAmountBeforeGst,
    commissionPct: STANDARD_COMMISSION.pct,
    propertyStateCode: params.propertyStateCode,
  });
  return { payoutBreakdown, transaction, metadata: stored ? { payoutBreakdown: stored } : {} };
}

/**
 * Creates an offline booking record end-to-end:
 * 1. Resolves/creates customer User and optional customer BillingDetails (GST); unregistered customers from ₹50,000 also give name and address (Rule 46(e))
 * 2. Resolves studio Listing and requires its GST state code (place of supply)
 * 3. Generates unique booking ID and Reservation record (CONFIRMED)
 * 4. Creates calendar slot blocks (skipping already reserved slots)
 * 5. Creates Transaction record (SUCCESS)
 * 6. Generates the payment receipt and emails it (the tax invoice follows when the booking ends)
 * 7. Dispatches WhatsApp confirmation to customer (no host message needed)
 * 8. Triggers Google Calendar sync
 */
export async function createOfflineBooking(
  data: CreateAdminOfflineBookingInput,
  adminUser: SafeUser
): Promise<OfflineBookingCreationResult> {
  // 1. Resolve Studio Listing from Platform
  const listing = await prisma.listing.findUnique({
    where: { id: data.listingId },
    include: { user: { select: { id: true, name: true, paymentDetails: { select: ownerGstSelect } } } },
  });

  if (!listing) {
    throw new UserFacingError("Selected studio was not found on the platform. Please select a valid studio.");
  }

  const ownerPayment = decryptOwnerGstProfile(listing.user?.paymentDetails);
  const gstOwnedBy = gstOwnerFor(ownerPayment);

  const actualLoc = listing.actualLocation as Record<string, unknown> | null;
  const studioAddress = typeof actualLoc?.display_name === "string"
    ? actualLoc.display_name
    : listing.locationValue || "Studio Address";

  const effectiveStateCode = listing.propertyStateCode;
  if (!effectiveStateCode || !isValidGstStateCode(effectiveStateCode)) {
    throw new UserFacingError("This studio has no valid state on its address. Edit the listing's location before booking it.");
  }

  // 2. Resolve Customer User. Contact details are optional: without an email the customer gets
  // an undeliverable placeholder (User.email is uniquely indexed, so it can't be left empty for
  // more than one user), and every send path skips it.
  const customerName = data.customerName?.trim() || "";
  const customerPhone = data.customerPhone?.trim() || "";
  const providedEmail = data.customerEmail?.toLowerCase().trim() || "";

  let customer = providedEmail
    ? await prisma.user.findUnique({ where: { email: providedEmail } })
    : null;

  if (!customer) {
    customer = await prisma.user.create({
      data: {
        email: providedEmail || offlinePlaceholderEmail(),
        name: customerName || "Offline customer",
        phone: customerPhone || undefined,
        role: UserRole.CUSTOMER,
        phone_verified: Boolean(customerPhone),
        email_verified: Boolean(providedEmail),
      },
    });
  } else {
    // Update name or phone if missing
    const updates: Prisma.UserUpdateInput = {};
    if (!customer.name && customerName) updates.name = customerName;
    if (!customer.phone && customerPhone) updates.phone = customerPhone;
    if (Object.keys(updates).length > 0) {
      customer = await prisma.user.update({
        where: { id: customer.id },
        data: updates,
      });
    }
  }

  let billingDetailId: string | undefined;
  let billingSnapshot: Record<string, string> = offlineBookingNeedsRecipientAddress(data)
    ? { customerStateCode: data.customerStateCode, customerName, customerAddress: data.customerAddress?.trim() || "" }
    : { customerStateCode: data.customerStateCode };

  if (data.customerGst) {
    const normalizedGstin = data.customerGst.toUpperCase().trim();
    const companyName = data.customerCompanyName?.trim() || customerName || "Customer";
    const billingAddress = data.customerBillingAddress?.trim() || studioAddress;

    let billing = await prisma.billingDetails.findFirst({
      where: {
        userId: customer.id,
        gstin: normalizedGstin,
      },
    });

    if (!billing) {
      billing = await prisma.billingDetails.create({
        data: {
          userId: customer.id,
          companyName,
          gstin: normalizedGstin,
          billingAddress,
          stateCode: data.customerStateCode,
          isDefault: true,
        },
      });
    } else if (billing.stateCode !== data.customerStateCode) {
      billing = await prisma.billingDetails.update({
        where: { id: billing.id },
        data: { stateCode: data.customerStateCode },
      });
    }

    billingDetailId = billing.id;
    billingSnapshot = {
      ...billingSnapshot,
      id: billing.id,
      companyName,
      gstin: normalizedGstin,
      billingAddress,
    };
  }

  // 4. Generate unique Booking ID & create Reservation
  const bookingId = generateBookingId();
  const startDate = new Date(`${data.bookingDate}T00:00:00.000Z`);
  const studioSets = await prisma.listingSet.findMany({
    where: { listingId: listing.id },
    select: { id: true, name: true, price: true, position: true },
    orderBy: { position: "asc" },
  });

  const selectedSetIds = Array.isArray(data.setIds) && data.setIds.length > 0
    ? data.setIds
    : studioSets.map((s) => s.id);
  if (selectedSetIds.some((id) => !studioSets.some((set) => set.id === id))) {
    throw new UserFacingError("One of the selected sets no longer belongs to this studio. Reselect the studio and try again.");
  }

  let includedSetId: string | null = null;
  if (selectedSetIds.length > 0 && studioSets.length > 0) {
    const matchedSets = studioSets
      .filter((s) => selectedSetIds.includes(s.id))
      .sort((a, b) => (a.price !== b.price ? a.price - b.price : a.position - b.position));
    includedSetId = matchedSets[0]?.id || null;
  }

  // The agreed price is pre-GST, like listed studio rates; GST goes on top exactly as at online checkout.
  const { total: totalWithGst } = addGst(data.price);

  const paidAt = new Date();
  const firstPaymentSeller = { gstOwnedBy, profile: ownerPayment, ownerName: listing.user?.name };
  if (v2SellerGstinProblem(firstPaymentSeller)) {
    throw new UserFacingError("The studio owner's GSTIN isn't valid. Correct it in their payment details before booking this studio.");
  }
  const flowStamp = invoiceFlowStamp(firstPaymentSeller);
  const payout = isV2(flowStamp)
    ? await v2OfflinePayout({ flowStamp, ownerId: listing.userId, propertyStateCode: effectiveStateCode, amount: totalWithGst, gstOwnedBy, paidAt })
    : await legacyOfflinePayout(data, { ownerPayment, propertyStateCode: effectiveStateCode, flowStamp, ownerId: listing.user?.id || listing.userId });
  const { payoutBreakdown } = payout;

  const reservationData: Prisma.ReservationUncheckedCreateInput = {
    bookingId,
    userId: customer.id,
    listingId: listing.id,
    startDate,
    startTime: data.startTime,
    endTime: data.endTime,
    totalPrice: totalWithGst,
    totalPriceInt: Math.round(totalWithGst),
    status: "CONFIRMED",
    ...flowStamp,
    billingDetailId,
    billingSnapshot,
    setIds: selectedSetIds,
    includedSetId: includedSetId || undefined,
    setPackageId: data.packageId || undefined,
    pricingSnapshot: {
      offlineBooking: true,
      bookingType: data.bookingType,
      packageId: data.packageId || undefined,
      packageName: data.packageName || undefined,
      setIds: selectedSetIds,
      setNames: studioSets.filter((s) => selectedSetIds.includes(s.id)).map((s) => s.name),
      hoursBooked: data.hoursBooked,
      price: data.price,
      paymentMadeVia: data.paymentMadeVia,
      paymentTerms: data.paymentTerms,
      internalNotes: data.internalNotes || undefined,
      payoutBreakdown,
      createdOfflineBy: adminUser.email || adminUser.name || "Admin",
      createdOfflineAt: new Date().toISOString(),
    },
  };

  // 5-6. Reservation, calendar slots and the payment record are one atomic
  // write: a partial failure would otherwise leave a confirmed booking with no
  // transaction, or blocked slots with no reservation.
  const { reservation, transaction } = await prisma.$transaction(async (tx) => {
      const slotProblem = await checkSlotNotBooked({
        listingId: listing.id,
        date: data.bookingDate,
        startTime: data.startTime,
        endTime: data.endTime,
        setIds: selectedSetIds,
        db: tx,
      });
      if (slotProblem) throw new UserFacingError(slotProblem, slotProblem === STUDIO_ALREADY_BOOKED ? 409 : 400);

      const createdReservation = await tx.reservation.create({ data: reservationData });

      const slots = reservationSlotRows({
        listingId: listing.id,
        reservationId: createdReservation.id,
        startDate,
        startTime: data.startTime,
        endTime: data.endTime,
        setIds: selectedSetIds,
      });
      if (!slots) throw new UserFacingError("Please choose a valid start and end time.");

      // Every slot is inserted rather than skipping taken ones, so the unique
      // index rejects the booking instead of silently double-booking the studio.
      await tx.reservationSlot.createMany({ data: slots });

      const createdTransaction = await tx.transaction.create({
        data: {
          userId: customer.id,
          listingId: listing.id,
          reservationId: createdReservation.id,
          bookingId,
          amount: totalWithGst,
          currency: "INR",
          status: "SUCCESS",
          purpose: "BASE_BOOKING",
          paymentMethod: data.paymentMadeVia,
          customerEmail: providedEmail || undefined,
          customerPhone: customerPhone || undefined,
          description: `Offline Booking - ${data.paymentMadeVia} (${data.paymentTerms})`,
          gstOwnedBy,
          sellerPan: v2StudioPan(flowStamp),
          ...payout.transaction,
          metadata: {
            offline: true,
            bookingType: data.bookingType,
            packageName: data.packageName,
            hoursBooked: data.hoursBooked,
            paymentMadeVia: data.paymentMadeVia,
            paymentTerms: data.paymentTerms,
            internalNotes: data.internalNotes,
            ...payout.metadata,
          },
        },
      });

      return { reservation: createdReservation, transaction: createdTransaction };
    })
    .catch((error) => {
      if (isReservationSlotUniqueConflict(error)) {
        throw new UserFacingError(STUDIO_ALREADY_BOOKED, 409);
      }
      throw error;
    });

  let emailSent = false;
  let whatsappSent = false;

  try {
    await ReservationService.ensurePostReservationSideEffects(transaction.id);

    const [receipt, updatedTxn] = await Promise.all([
      prisma.paymentVoucher.findUnique({
        where: { idempotencyKey: voucherKey("RECEIPT_VOUCHER", transaction.id) },
        select: { emailSentAt: true },
      }),
      prisma.transaction.findUnique({
        where: { id: transaction.id },
        select: { whatsappSentCustomer: true },
      }),
    ]);
    emailSent = Boolean(receipt?.emailSentAt);
    whatsappSent = Boolean(updatedTxn?.whatsappSentCustomer);
  } catch (sideEffectErr) {
    console.error("[OfflineBooking] Post-reservation side effects failed:", sideEffectErr);
  }

  return {
    bookingId,
    reservationId: reservation.id,
    emailSent,
    whatsappSent,
    customerEmailProvided: Boolean(providedEmail),
    customerPhoneProvided: Boolean(customerPhone),
    payoutBreakdown,
  };
}
