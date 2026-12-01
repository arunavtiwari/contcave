const IST_TIME_ZONE = "Asia/Kolkata";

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
