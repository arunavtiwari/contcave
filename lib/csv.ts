const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  const safe = FORMULA_TRIGGER.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

function saveCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadCustomCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
): void {
  if (rows.length === 0 || typeof window === "undefined") return;
  saveCsv(filename, toCsv(headers, rows));
}

export type CsvSection = { title: string; headers: string[]; rows: Array<Array<unknown>> };

/** Several tables in one CSV, each under its title row and separated by a blank line. */
function toCsvSections(sections: CsvSection[]): string {
    return sections.map((section) => [csvCell(section.title), toCsv(section.headers, section.rows)].join("\n")).join("\n\n");
}

export function downloadCsvSections(filename: string, sections: CsvSection[]): void {
    if (typeof window === "undefined") return;
    saveCsv(filename, toCsvSections(sections));
}

/** A list as CSV, with an optional notice line above the table (separated by a blank line). */
export function recordsToCsv(rows: Array<Record<string, unknown>>, notice?: string | null): string {
  const headers = rows.length ? Object.keys(rows[0]) : [];
  const table = rows.length ? toCsv(headers, rows.map((row) => headers.map((header) => row[header]))) : "";
  return notice ? [csvCell(notice), table].filter(Boolean).join("\n\n") : table;
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>, notice?: string | null): void {
  if ((rows.length === 0 && !notice) || typeof window === "undefined") return;
  saveCsv(filename, recordsToCsv(rows, notice));
}
