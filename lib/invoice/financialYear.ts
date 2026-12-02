export const IST_TIME_ZONE = "Asia/Kolkata";

/** India Standard Time is UTC+5:30 all year. */
export const IST_OFFSET_MS = 330 * 60 * 1000;

/** Start of the Indian financial year (1 April, IST) containing `date`. */
export function financialYearStart(date = new Date()): Date {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return new Date(Date.UTC(year, 3, 1) - IST_OFFSET_MS);
}

/** "2026-27" as a date range: 1 April 2026 IST up to, not including, 1 April 2027 IST. */
export function financialYearRange(financialYear: string): { gte: Date; lt: Date } {
  const match = /^(\d{4})-(\d{2})$/.exec(financialYear);
  const start = match ? Number(match[1]) : NaN;
  if (!match || (start + 1) % 100 !== Number(match[2])) throw new Error(`Financial year ${financialYear} is invalid`);
  return {
    gte: new Date(Date.UTC(start, 3, 1) - IST_OFFSET_MS),
    lt: new Date(Date.UTC(start + 1, 3, 1) - IST_OFFSET_MS),
  };
}

/** Indian financial year (1 April to 31 March, IST) containing `date`, as "2026-27". */
export function getFinancialYear(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

/** "2026-27" as the "2627" segment printed in document numbers. */
export function financialYearShort(financialYear: string) {
  const [start, end] = financialYear.split("-");
  return `${start.slice(-2)}${end}`;
}
