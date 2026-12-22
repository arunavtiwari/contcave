import "server-only";

import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { roundMoney } from "@/lib/money";
import prisma from "@/lib/prismadb";
import { type ManualRefund, type RefundResult, RefundService } from "@/lib/refund/service";

const cancelledBookingSchema = z.object({
  type: z.literal("BOOKING"),
  kind: z.enum(["CUSTOMER", "STUDIO", "MISREPRESENTATION"]),
  actorId: z.string(),
  staff: z.boolean(),
  paid: z.number(),
  refund: z.number(),
  cancellationFee: z.number().default(0),
  bookingValue: z.number(),
  recovery: z.object({ amount: z.number(), reason: z.string() }).nullable(),
  manualRefund: z.object({ mode: z.string(), reference: z.string().nullable() }).nullable(),
});

const withdrawnRequestSchema = z.object({
  type: z.literal("REQUEST"),
  outcome: z.enum(["DECLINED", "CANCELLED"]),
  rejectReason: z.string().nullable(),
  refundNote: z.string(),
  refundKey: z.string(),
  refund: z.number(),
});

export type CancelledBookingTask = z.infer<typeof cancelledBookingSchema>;
export type WithdrawnRequestTask = z.infer<typeof withdrawnRequestSchema>;

const taskSchema = z.discriminatedUnion("type", [cancelledBookingSchema, withdrawnRequestSchema]);

export const parseCancellationTask = (value: Prisma.JsonValue | null) => taskSchema.safeParse(value).data ?? null;

/** Written with the status change, so whatever interrupts the cancellation the sweep knows what is left to do. */
export const openCancellation = (task: z.infer<typeof taskSchema>, now: Date) => ({
  cancellationOpenedAt: now,
  cancellationRefundDue: task.refund > 0 ? task.refund : null,
  cancellationTask: task,
}) satisfies Prisma.ReservationUpdateManyMutationInput;

/** Written when nothing was refunded and the booking goes back to how it was. */
export const undoneCancellation = { cancellationOpenedAt: null, cancellationRefundDue: null } satisfies Prisma.ReservationUpdateManyMutationInput;

export async function closeCancellation(reservationId: string) {
  await prisma.reservation.update({ where: { id: reservationId }, data: { cancellationOpenedAt: null } });
}

/** How long a run may take to send the notices before another one sends them instead. */
const NOTICE_CLAIM_MS = 10 * 60 * 1000;

/** Tells the customer and the studio once, whichever run gets to it; true when they have been told. A notice that was interrupted is sent by a later run. */
export async function notifyCancellationOnce(reservationId: string, send: () => Promise<void>): Promise<boolean> {
  const notTold: Prisma.ReservationWhereInput = { id: reservationId, OR: [{ cancellationNotifiedAt: null }, { cancellationNotifiedAt: { isSet: false } }] };
  const now = new Date();
  const claimed = await prisma.reservation.updateMany({
    where: {
      AND: [notTold, {
        OR: [
          { cancellationNoticeClaimedAt: null },
          { cancellationNoticeClaimedAt: { isSet: false } },
          { cancellationNoticeClaimedAt: { lt: new Date(now.getTime() - NOTICE_CLAIM_MS) } },
        ],
      }],
    },
    data: { cancellationNoticeClaimedAt: now },
  });
  if (claimed.count !== 1) return (await prisma.reservation.count({ where: notTold })) === 0;
  try {
    await send();
  } catch (error) {
    console.error("[Cancellation] Notice failed; the invoice-retry sweep sends it", { reservationId, error });
    return false;
  }
  await prisma.reservation.update({ where: { id: reservationId }, data: { cancellationNotifiedAt: new Date() } });
  return true;
}

export type OwedRefund = { refund: RefundResult; settled: boolean; error?: unknown };

/**
 * Pays the refund a cancellation owes, under its own key so finishing it later never refunds twice. When Cashfree
 * refuses it before any money moved, `undo` puts the booking back and the error reaches the caller; without `undo` (the
 * sweep), or once some money moved, the cancellation stands and the sweep refunds the rest.
 */
export async function payOwedRefund(params: {
  reservationId: string;
  amount: number;
  note: string;
  refundKey: string;
  manual?: ManualRefund;
  undo?: () => Promise<unknown>;
}): Promise<OwedRefund> {
  const { reservationId, refundKey } = params;
  if (params.amount <= 0) return { refund: { refunded: 0, pending: 0, vouchers: [], creditNotes: [] }, settled: true };
  try {
    const refund = await RefundService.refund({ reservationId, amount: params.amount, note: params.note, refundKey, manual: params.manual });
    const settled = refund.pending === 0;
    if (settled) await prisma.reservation.update({ where: { id: reservationId }, data: { cancellationRefundDue: null } });
    return { refund, settled };
  } catch (error) {
    const moved = await prisma.paymentRefund.findMany({ where: { reservationId, refundKey, status: { in: ["SUCCEEDED", "PENDING"] } }, select: { amount: true, status: true } });
    if (moved.length === 0 && params.undo) {
      await params.undo();
      throw error;
    }
    console.error("[Cancellation] Refund incomplete; the invoice-retry sweep finishes it", { reservationId, error });
    const total = (status: "SUCCEEDED" | "PENDING") => roundMoney(moved.filter((item) => item.status === status).reduce((sum, item) => sum + item.amount, 0));
    return { refund: { refunded: total("SUCCEEDED"), pending: total("PENDING"), vouchers: [], creditNotes: [] }, settled: false, error };
  }
}
