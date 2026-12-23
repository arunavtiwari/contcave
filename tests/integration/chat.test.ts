import type { ReservationStatus } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { sendChatMessage } from "@/lib/chat/actions";
import { getAuthorizedChatReservation } from "@/lib/chat/reservation";
import { CHAT_DAYS_AFTER_COMPLETION, writableChatWhere } from "@/lib/reservation/status";
import { DAY_MS, MINUTE_MS } from "@/lib/time";

import { createActiveListingFixture, createUserFixture, prisma } from "../support/db";
import { trackCreated } from "../support/run-state";

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/app/actions/getCurrentUser", () => ({ default: getCurrentUser }));
vi.mock("@/lib/ably-server", () => ({ publishRealtime: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const WINDOW_MS = CHAT_DAYS_AFTER_COMPLETION * DAY_MS;

describe("booking chat after the session", () => {
  let guestId = "";
  let ownerId = "";
  let reservationId = "";

  beforeAll(async () => {
    const suffix = `chat-${Date.now()}`;
    const [{ user: owner }, { user: guest }] = await Promise.all([
      createUserFixture({ role: "OWNER", verified: true, suffix: `${suffix}-owner` }),
      createUserFixture({ role: "CUSTOMER", verified: true, suffix: `${suffix}-guest` }),
    ]);
    const listing = await createActiveListingFixture(owner.id, suffix);
    const reservation = await prisma.reservation.create({
      data: {
        userId: guest.id, listingId: listing.id, bookingId: `BKG-${crypto.randomUUID().slice(0, 12)}`,
        startDate: new Date(Date.now() - 8 * DAY_MS), startTime: "10:00 AM", endTime: "12:00 PM",
        totalPrice: 2832, status: "COMPLETED", invoiceFlow: "V2",
      },
    });
    trackCreated("reservation", reservation.id);
    guestId = guest.id;
    ownerId = owner.id;
    reservationId = reservation.id;
  });

  beforeEach(() => prisma.reservationChatMessage.deleteMany({ where: { reservationId } }));
  afterAll(() => prisma.reservationChatMessage.deleteMany({ where: { reservationId } }));

  const setBooking = (status: ReservationStatus, completedAt: Date | null) =>
    prisma.reservation.update({ where: { id: reservationId }, data: { status, completedAt } });

  const sendAs = (userId: string) => {
    getCurrentUser.mockResolvedValue({ id: userId, name: "QA", email: "qa@example.com" });
    return sendChatMessage(reservationId, "Did I leave a tripod behind?");
  };

  it("lets both sides write until 7 days after completion", async () => {
    await setBooking("COMPLETED", new Date(Date.now() - WINDOW_MS + MINUTE_MS));
    expect(await sendAs(guestId)).toMatchObject({ success: true });
    expect(await sendAs(ownerId)).toMatchObject({ success: true });
    const chat = await getAuthorizedChatReservation(reservationId, guestId);
    expect(chat).toMatchObject({ readOnly: false, counterpartWhatsAppUrl: expect.stringContaining("wa.me") });
    expect(chat?.messages).toHaveLength(2);
  });

  it.each<[string, ReservationStatus, () => Date | null]>([
    ["7 days after completion", "COMPLETED", () => new Date(Date.now() - WINDOW_MS - MINUTE_MS)],
    ["without a completion time", "COMPLETED", () => null],
    ["once cancelled", "CANCELLED", () => null],
    ["after a no-show", "NO_SHOW", () => null],
  ])("refuses messages %s", async (_when, status, completedAt) => {
    await setBooking(status, completedAt());
    expect(await sendAs(guestId)).toMatchObject({ success: false, closed: true });
    expect(await sendAs(ownerId)).toMatchObject({ success: false, closed: true });
    expect(await getAuthorizedChatReservation(reservationId, guestId)).toMatchObject({ readOnly: true, counterpartWhatsAppUrl: null, messages: [] });
  });

  it("closes the write itself at the same moment as the rule", async () => {
    const completedAt = new Date("2026-12-01T10:00:00.000Z");
    const closesAt = completedAt.getTime() + WINDOW_MS;
    const writableAt = (time: number) => prisma.reservation.count({ where: { id: reservationId, ...writableChatWhere(new Date(time)) } });
    await setBooking("COMPLETED", completedAt);
    expect(await writableAt(closesAt)).toBe(1);
    expect(await writableAt(closesAt + 1)).toBe(0);
    await setBooking("COMPLETED", null);
    expect(await writableAt(closesAt)).toBe(0);
  });
});
