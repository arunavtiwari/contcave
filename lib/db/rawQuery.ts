/** Matches ids stored as ObjectIds and, in odd older records, as plain strings. */
export const rawIdIn = (ids: string[]) => ({ $in: ids.flatMap((id) => [{ $oid: id }, id]) });

export const rawDate = (date: Date) => ({ $date: date.toISOString() });

/** Raw reads are typed as a plain object, so anything but a list means the read can't be trusted. */
export function rawRecords(result: unknown): unknown[] {
  if (!Array.isArray(result)) throw new Error("The database returned an unexpected result");
  return result;
}
