import { isE2eEffectDisabled } from "../../lib/e2e-guards";
import { deleteStoredMedia } from "../../lib/storage/mediaCleanup";
import { prisma } from "./db";
import { getE2EEnv } from "./env";
import { RunState } from "./run-state";

function unique(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => !!value)));
}

function jsonStrings(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(jsonStrings);
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).flatMap(jsonStrings);
  }
  return [];
}

/** Drops the document series of studio GSTINs the run sold under, once no remaining document was issued under them. */
async function deleteUnusedSellerSeries(gstins: string[]) {
  for (const gstin of gstins) {
    const [invoices, vouchers] = await Promise.all([
      prisma.invoice.count({ where: { sellerGstin: gstin } }),
      prisma.paymentVoucher.count({ where: { sellerGstin: gstin } }),
    ]);
    if (invoices + vouchers > 0) continue;
    const sellerKey = `GSTIN:${gstin}`;
    await prisma.documentSequence.deleteMany({ where: { sellerKey } });
    await prisma.sellerSeriesCode.deleteMany({ where: { sellerKey } });
  }
}

export async function cleanupE2ERun(state: RunState) {
  const env = getE2EEnv();
  const runId = state.runId;

  if (!runId.startsWith("qa-e2e-")) {
    throw new Error(`Refusing cleanup for non-QA run id: ${runId}`);
  }

  const trackedUserIds = state.created.user || [];
  const trackedListingIds = state.created.listing || [];

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { id: { in: trackedUserIds } },
        { email: { contains: runId } },
        { name: { contains: runId } },
      ],
    },
    select: { id: true, profileImage: true, image: true },
  });
  const userIds = unique([...trackedUserIds, ...users.map((user) => user.id)]);

  const listings = await prisma.listing.findMany({
    where: {
      OR: [
        { id: { in: trackedListingIds } },
        { userId: { in: userIds } },
        { title: { contains: runId } },
        { slug: { contains: runId.toLowerCase() } },
        { description: { contains: "QA staging listing created by enterprise E2E validation" } },
      ],
    },
  });
  const listingIds = unique([...trackedListingIds, ...listings.map((listing) => listing.id)]);

  const reservations = await prisma.reservation.findMany({
    where: {
      OR: [
        { id: { in: state.created.reservation || [] } },
        { userId: { in: userIds } },
        { listingId: { in: listingIds } },
      ],
    },
    select: { id: true, sellerType: true, sellerGstin: true },
  });
  const reservationIds = unique([...state.created.reservation, ...reservations.map((reservation) => reservation.id)]);
  const studioSellerGstins = unique(reservations.filter((reservation) => reservation.sellerType === "STUDIO").map((reservation) => reservation.sellerGstin));

  const transactions = await prisma.transaction.findMany({
    where: {
      OR: [
        { id: { in: state.created.transaction || [] } },
        { userId: { in: userIds } },
        { listingId: { in: listingIds } },
        { reservationId: { in: reservationIds } },
      ],
    },
    select: { id: true },
  });
  const transactionIds = unique([...state.created.transaction, ...transactions.map((transaction) => transaction.id)]);

  const invoices = await prisma.invoice.findMany({
    where: {
      OR: [
        { id: { in: state.created.invoice || [] } },
        { userId: { in: userIds } },
        { reservationId: { in: reservationIds } },
        { transactionId: { in: transactionIds } },
      ],
    },
    select: { id: true, invoiceUrl: true, idempotencyKey: true },
  });
  const invoiceIds = unique([...state.created.invoice, ...invoices.map((invoice) => invoice.id)]);
  const invoiceIdempotencyKeys = unique(invoices.map((invoice) => invoice.idempotencyKey));

  const vouchers = await prisma.paymentVoucher.findMany({
    where: {
      OR: [
        { id: { in: state.created.voucher || [] } },
        { userId: { in: userIds } },
        { reservationId: { in: reservationIds } },
        { transactionId: { in: transactionIds } },
      ],
    },
    select: { id: true, voucherUrl: true, idempotencyKey: true },
  });
  const voucherIds = unique([...(state.created.voucher || []), ...vouchers.map((voucher) => voucher.id)]);
  const voucherIdempotencyKeys = unique(vouchers.map((voucher) => voucher.idempotencyKey));

  const publicRefs = unique([
    ...state.created.r2Key,
    ...listings.flatMap((listing) => [
      ...listing.imageSrc,
      listing.videoSrc,
      ...jsonStrings(listing.verifications),
    ]),
    ...users.flatMap((user) => [user.profileImage, user.image]),
  ]);
  const privateRefs = unique([
    ...(state.created.r2PrivateRef || []),
    ...listings.flatMap((listing) => jsonStrings(listing.verifications)),
    ...invoices.map((invoice) => invoice.invoiceUrl),
    ...vouchers.map((voucher) => voucher.voucherUrl),
  ]);

  const recoveries = await prisma.studioRecovery.findMany({
    where: { OR: [{ reservationId: { in: reservationIds } }, { ownerId: { in: userIds } }] },
    select: { id: true },
  });
  const recoveryIds = recoveries.map((recovery) => recovery.id);
  await prisma.recoveryDeduction.deleteMany({ where: { OR: [{ recoveryId: { in: recoveryIds } }, { transactionId: { in: transactionIds } }] } });
  await prisma.studioRecovery.deleteMany({ where: { id: { in: recoveryIds } } });
  await prisma.payoutCommissionCredit.deleteMany({ where: { OR: [{ transactionId: { in: transactionIds } }, { invoiceId: { in: invoiceIds } }] } });
  await prisma.paymentRefund.deleteMany({ where: { OR: [{ reservationId: { in: reservationIds } }, { transactionId: { in: transactionIds } }] } });
  await prisma.reservationChatMessage.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.auditLog.deleteMany({ where: { resourceId: { in: [...reservationIds, ...transactionIds, ...invoiceIds, ...voucherIds] } } });
  await prisma.paymentVoucher.deleteMany({ where: { id: { in: voucherIds } } });
  await prisma.paymentVoucherIdempotencyLock.deleteMany({
    where: {
      OR: [
        { id: { in: state.created.voucherLock || [] } },
        { idempotencyKey: { in: voucherIdempotencyKeys } },
      ],
    },
  });
  await prisma.paymentVoucherSequence.deleteMany({ where: { id: { in: state.created.voucherSequence || [] } } });
  await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
  await prisma.invoiceIdempotencyLock.deleteMany({ where: { idempotencyKey: { in: invoiceIdempotencyKeys } } });
  await prisma.invoiceSeriesCode.deleteMany({ where: { ownerId: { in: userIds } } });
  await deleteUnusedSellerSeries(studioSellerGstins);
  await prisma.review.deleteMany({
    where: {
      OR: [
        { userId: { in: userIds } },
        { listingId: { in: listingIds } },
        { reservationId: { in: reservationIds } },
      ],
    },
  });
  await prisma.transaction.deleteMany({ where: { id: { in: transactionIds } } });
  await prisma.reservationSlot.deleteMany({ where: { reservationId: { in: reservationIds } } });
  await prisma.reservation.deleteMany({ where: { id: { in: reservationIds } } });
  await prisma.billingDetails.deleteMany({
    where: {
      OR: [{ id: { in: state.created.billingDetails || [] } }, { userId: { in: userIds } }],
    },
  });
  await prisma.paymentDetails.deleteMany({
    where: {
      OR: [{ id: { in: state.created.paymentDetails || [] } }, { userId: { in: userIds } }],
    },
  });
  await prisma.package.deleteMany({ where: { listingId: { in: listingIds } } });
  await prisma.listingSet.deleteMany({ where: { listingId: { in: listingIds } } });
  await prisma.listingBlock.deleteMany({ where: { listingId: { in: listingIds } } });
  await prisma.dayStatus.deleteMany({ where: { listingId: { in: listingIds } } });
  await prisma.customAmenities.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.listing.deleteMany({ where: { id: { in: listingIds } } });
  await prisma.paymentVoucher.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  const publicMedia = await deleteStoredMedia(publicRefs, userIds);
  const privateMedia = isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")
    ? { deleted: 0, failed: 0 }
    : await deleteStoredMedia(privateRefs, userIds);
  await prisma.$disconnect();

  console.warn(
    `[e2e] Cleaned run ${runId} on ${env.baseUrl}: ${userIds.length} users, ${listingIds.length} listings, ${reservationIds.length} reservations, ` +
      `${transactionIds.length} transactions, ${invoiceIds.length} invoices, ${voucherIds.length} vouchers, ` +
      `${publicMedia.deleted + privateMedia.deleted} stored files (${publicMedia.failed + privateMedia.failed} failed)`
  );
}
