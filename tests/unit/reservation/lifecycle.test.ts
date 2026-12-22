import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, ensureReceiptVoucher } = vi.hoisted(() => {
    process.env.ENCRYPTION_MASTER_KEY ??= "unit-test-key-unit-test-key-unit-test-key";
    return {
        db: {
            $transaction: vi.fn(),
            reservation: { findUnique: vi.fn() },
            transaction: { findUnique: vi.fn(), updateMany: vi.fn() },
            extensionRequest: { findMany: vi.fn(), updateMany: vi.fn() },
            reservationChatMessage: { create: vi.fn() },
        },
        ensureReceiptVoucher: vi.fn(),
    };
});

vi.mock("@/lib/prismadb", () => ({ default: db }));
vi.mock("@/lib/payment-voucher/service", () => ({
    PaymentVoucherService: { ensureReceiptVoucherForTransaction: ensureReceiptVoucher },
}));

import { PostBookingService } from "@/lib/post-booking/service";
import { ReservationService } from "@/lib/reservation/service";

const OWNER_ID = "a".repeat(24);
const RESERVATION_ID = "b".repeat(24);

const reservation = (fields: Record<string, unknown>) => ({
    id: RESERVATION_ID,
    status: "PENDING_APPROVAL",
    createdAt: new Date("2026-01-04T00:00:00.000Z"),
    startDate: new Date("2026-01-05T00:00:00.000Z"),
    startTime: "10:00 AM",
    endTime: "12:00 PM",
    user: { email: "guest@example.com", phone: null },
    listing: { userId: OWNER_ID, user: { id: OWNER_ID, email: "host@example.com", phone: null, paymentDetails: null } },
    Transaction: [{ id: "t1", emailSentCustomer: false, emailSentOwner: false }],
    ...fields,
});

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
    db.reservationChatMessage.create.mockResolvedValue({});
});

describe("ReservationService", () => {
    it("refuses to approve a request that has expired", async () => {
        db.reservation.findUnique.mockResolvedValue(reservation({}));
        await expect(ReservationService.approve(RESERVATION_ID, OWNER_ID)).rejects.toThrow("has expired");
        expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("sends no booking confirmation once a booking is cancelled or completed", async () => {
        db.transaction.findUnique.mockResolvedValue({ reservationId: RESERVATION_ID, purpose: "BASE_BOOKING" });
        for (const status of ["CANCELLED", "COMPLETED"]) {
            db.reservation.findUnique.mockResolvedValue(reservation({ status }));
            await ReservationService.ensurePostReservationSideEffects("t1");
        }
        expect(db.reservation.findUnique).toHaveBeenCalledTimes(2);
        expect(ensureReceiptVoucher).not.toHaveBeenCalled();
        expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });
});

describe("PostBookingService.expireExtensionRequests", () => {
    it("reports a request paid meanwhile as skipped", async () => {
        db.extensionRequest.findMany.mockResolvedValue([{ id: "e1", reservationId: "r1" }, { id: "e2", reservationId: "r2" }]);
        db.extensionRequest.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
        await expect(PostBookingService.expireExtensionRequests()).resolves.toEqual([
            { id: "e1", status: "skipped" },
            { id: "e2", status: "expired" },
        ]);
    });

    it("still expires the rest when one fails, then reports the failure", async () => {
        db.extensionRequest.findMany.mockResolvedValue([{ id: "e1", reservationId: "r1" }, { id: "e2", reservationId: "r2" }]);
        db.extensionRequest.updateMany.mockRejectedValueOnce(new Error("write conflict")).mockResolvedValueOnce({ count: 1 });
        await expect(PostBookingService.expireExtensionRequests()).rejects.toThrow("1 of 2 expiries failed");
        expect(db.extensionRequest.updateMany).toHaveBeenCalledTimes(2);
    });
});
