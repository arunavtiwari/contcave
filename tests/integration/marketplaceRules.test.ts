import { describe, expect, it } from "vitest";

import { resolveGuestBuyer } from "@/lib/booking/guestCheckout";
import { getAuthorizedChatReservation } from "@/lib/chat/reservation";
import { ListingService } from "@/lib/listing/service";
import { ReservationService } from "@/lib/reservation/service";
import { ReviewService } from "@/lib/review/service";
import { DAY_MS } from "@/lib/time";

import { createActiveListingFixture, createUserFixture, prisma } from "../support/db";
import { trackCreated } from "../support/run-state";

async function booking(name: string, status: "CONFIRMED" | "PENDING_APPROVAL" | "COMPLETED", completedAt?: Date) {
  const suffix = `${name}-${Date.now()}`;
  const { user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix: `${suffix}-owner` });
  const { user: guest } = await createUserFixture({ role: "CUSTOMER", verified: true, suffix: `${suffix}-guest` });
  const listing = await createActiveListingFixture(owner.id, suffix);
  const reservation = await prisma.reservation.create({
    data: {
      userId: guest.id, listingId: listing.id, bookingId: `BKG-${crypto.randomUUID().slice(0, 12)}`,
      startDate: new Date(Date.now() + (completedAt ? -20 : 3) * DAY_MS), startTime: "10:00 AM", endTime: "12:00 PM",
      totalPrice: 2832, status, completedAt, invoiceFlow: "V2",
    },
  });
  trackCreated("reservation", reservation.id);
  return { owner, guest, listing, reservation };
}

describe("marketplace rules", () => {
  it("doesn't book a guest onto an account whose email was never confirmed", async () => {
    const { user } = await createUserFixture({ role: "CUSTOMER", suffix: `unproven-${Date.now()}` });
    const typed = { name: "Someone Else", email: user.email!, phone: "9876500000" };
    await expect(resolveGuestBuyer(typed)).rejects.toThrow(/already has an account/);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ name: user.name, phone: user.phone });

    await prisma.user.update({ where: { id: user.id }, data: { email_verified: true } });
    expect(await resolveGuestBuyer(typed)).toMatchObject({ id: user.id, accountCreated: false });
  });

  it("keeps the studio's address while guests have open bookings", async () => {
    const { owner, listing, reservation } = await booking("address", "CONFIRMED");
    const moved = {
      actualLocation: { ...(listing.actualLocation as object), display_name: "Hauz Khas, New Delhi, Delhi, India", latlng: [28.5494, 77.2001] },
    };
    await expect(ListingService.updateListing(owner.id, listing.id, moved)).rejects.toThrow(/open bookings/);
    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: "CANCELLED" } });
    expect((await ListingService.updateListing(owner.id, listing.id, moved)).actualLocation).toMatchObject({ display_name: "Hauz Khas, New Delhi, Delhi, India" });
  });

  it("shares phone numbers only once a booking is confirmed", async () => {
    const { guest, reservation } = await booking("phone", "PENDING_APPROVAL");
    expect((await getAuthorizedChatReservation(reservation.id, guest.id))?.counterpartWhatsAppUrl).toBeNull();
    await prisma.reservation.update({ where: { id: reservation.id }, data: { status: "CONFIRMED" } });
    expect((await getAuthorizedChatReservation(reservation.id, guest.id))?.counterpartWhatsAppUrl).toMatch(/^https:\/\/wa\.me\//);
  });

  it("closes reviews 14 days after the session", async () => {
    const { guest, listing, reservation } = await booking("review", "COMPLETED", new Date(Date.now() - 15 * DAY_MS));
    const review = { listingId: listing.id, reservationId: reservation.id, rating: 5, comment: "Lovely light and a helpful host" };
    expect(await ReservationService.checkUserBooking(guest.id, listing.id)).toBeNull();
    await expect(ReviewService.createReview(guest.id, review)).rejects.toThrow(/14 days/);

    await prisma.reservation.update({ where: { id: reservation.id }, data: { completedAt: new Date(Date.now() - 13 * DAY_MS) } });
    expect(await ReservationService.checkUserBooking(guest.id, listing.id)).toMatchObject({ canReview: true });
    const created = await ReviewService.createReview(guest.id, review);
    await prisma.review.delete({ where: { id: created.id } });
  });
});
