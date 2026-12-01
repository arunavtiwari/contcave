export type RefundablePayment = { id: string; createdAt: Date; refundable: number };

const toPaise = (value: number) => Math.round((value + Number.EPSILON) * 100);

/** Plan section 6: a refund across several payments comes from the newest payment first. */
export function allocateRefund(amount: number, payments: RefundablePayment[]): Array<{ id: string; amount: number }> {
  let remaining = toPaise(amount);
  const available = payments.reduce((sum, payment) => sum + Math.max(0, toPaise(payment.refundable)), 0);
  if (remaining <= 0) throw new Error("Refund amount must be greater than zero");
  if (remaining > available) throw new Error("Refund is more than the booking has left to refund");

  const newestFirst = [...payments].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  const allocations: Array<{ id: string; amount: number }> = [];
  for (const payment of newestFirst) {
    if (remaining === 0) break;
    const share = Math.min(remaining, Math.max(0, toPaise(payment.refundable)));
    if (share === 0) continue;
    allocations.push({ id: payment.id, amount: share / 100 });
    remaining -= share;
  }
  return allocations;
}

/** `share` of what is left to refund, to the paisa. */
export function refundAmountFor(share: number, payments: RefundablePayment[]) {
  return toPaise(payments.reduce((sum, payment) => sum + payment.refundable, 0) * share) / 100;
}
