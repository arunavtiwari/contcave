import { afterEach, describe, expect, it } from "vitest";

import { ListingService } from "@/lib/listing/service";
import { UserService } from "@/lib/user/service";

import { createActiveListingFixture, createStaffUserFixture, createUserFixture, prisma } from "../support/db";
import { trackCreated } from "../support/run-state";

const HOUR = 60 * 60 * 1000;
let cleanup: Array<() => Promise<unknown>> = [];

afterEach(async () => {
  for (const undo of cleanup) await undo();
  cleanup = [];
});

async function bookedStudio(name: string) {
  const { user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix: `${name}-owner` });
  const { user: guest } = await createUserFixture({ role: "CUSTOMER", suffix: `${name}-guest` });
  const { user: admin } = await createStaffUserFixture("ADMIN", name);
  const listing = await createActiveListingFixture(owner.id, name);
  const reservation = await prisma.reservation.create({
    data: {
      userId: guest.id, listingId: listing.id, bookingId: `BKG-${crypto.randomUUID().slice(0, 12)}`,
      startDate: new Date(Date.now() + 72 * HOUR), startTime: "10:00 AM", endTime: "12:00 PM", totalPrice: 2832, status: "CONFIRMED", invoiceFlow: "V2",
    },
  });
  trackCreated("reservation", reservation.id);
  const payment = await prisma.transaction.create({
    data: { userId: guest.id, listingId: listing.id, reservationId: reservation.id, amount: 2832, status: "SUCCESS", purpose: "BASE_BOOKING", cfOrderId: `qa_open_${reservation.id}` },
  });
  trackCreated("transaction", payment.id);
  return { owner, guest, admin, listing, reservation, payment };
}

describe("removing a studio or an account with bookings or money still open", () => {
  it("is refused for the guest, the host and an admin until the booking, refund and payout are settled", async () => {
    const { owner, guest, admin, listing, reservation, payment } = await bookedStudio(`open-${Date.now()}`);
    const attempts = {
      guest: () => UserService.deleteProfile(guest.email!),
      host: () => UserService.deleteProfile(owner.email!),
      hostStudio: () => ListingService.deleteListing(owner.id, listing.id),
      adminStudio: () => ListingService.deleteListing(admin.id, listing.id, true),
    };
    for (const attempt of Object.values(attempts)) await expect(attempt()).rejects.toThrow(/1 open booking\. Complete or cancel/);

    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    const refund = await prisma.paymentRefund.create({
      data: { refundId: `qa_open_refund_${reservation.id}`, refundKey: "rf_open", transactionId: payment.id, reservationId: reservation.id, amount: 100, note: "Goodwill", method: "MANUAL", status: "PENDING" },
    });
    cleanup.push(() => prisma.paymentRefund.deleteMany({ where: { reservationId: reservation.id } }));
    for (const attempt of Object.values(attempts)) await expect(attempt()).rejects.toThrow(/1 refund in progress/);

    await prisma.paymentRefund.update({ where: { id: refund.id }, data: { status: "SUCCEEDED", documentedAt: new Date() } });
    await prisma.transaction.update({ where: { id: payment.id }, data: { payoutDueAt: new Date(Date.now() + 24 * HOUR) } });
    for (const attempt of [attempts.host, attempts.hostStudio, attempts.adminStudio]) await expect(attempt()).rejects.toThrow(/1 payout still to be sent/);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).toMatchObject({ active: true });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).toMatchObject({ markedForDeletion: false });

    await attempts.guest();
    expect(await prisma.user.findUniqueOrThrow({ where: { id: guest.id } })).toMatchObject({ markedForDeletion: true });
    await prisma.transaction.update({ where: { id: payment.id }, data: { payoutSplitAt: new Date() } });
    await attempts.hostStudio();
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).archivedAt).toBeInstanceOf(Date);
    await attempts.host();
    expect(await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).toMatchObject({ markedForDeletion: true });
  });
});
