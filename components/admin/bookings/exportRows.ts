const exportValue = (value: unknown) => (value !== null && typeof value === "object" ? JSON.stringify(value) : value);

export const toExportRows = (rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> =>
  rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, exportValue(value)])));
