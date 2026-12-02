/**
 * Interactive transaction limits for the remote Atlas database. Prisma's defaults (2 s to start, 5 s to commit) fit a
 * local database; a payout claim or refund settlement makes a dozen round trips, which can take longer than 5 s, and
 * an expired transaction rolls back after the work was done. MongoDB's own transaction lifetime limit is 60 s.
 */
export const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;
