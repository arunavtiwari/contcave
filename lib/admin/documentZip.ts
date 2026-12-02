import { formatInTimeZone } from "date-fns-tz";

import { IST_TIME_ZONE } from "@/lib/invoice/financialYear";

/** Documents one ZIP download may hold; larger lists must be narrowed first. */
export const ZIP_DOCUMENT_CAP = 300;

export type ZipList = "customer" | "owner";

export const zipCapMessage = (count: number) =>
    `This list has ${count} documents. Narrow the filters to ${ZIP_DOCUMENT_CAP} or fewer to download them as a ZIP.`;

const safePart = (value: string) => value.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "document";

/** `2026-11-30_CCM-2627-001.pdf`: the issue date (IST) first, so the files sort by date. */
export function zipEntryName(document: { number: string; issuedAt: Date | null }) {
    const date = document.issuedAt ? formatInTimeZone(document.issuedAt, IST_TIME_ZONE,"yyyy-MM-dd") : "undated";
    return `${date}_${safePart(document.number)}.pdf`;
}

/** Entry names with a counter added to any repeat, so no file in the ZIP overwrites another. */
export function uniqueEntryNames(names: string[]) {
    const seen = new Map<string, number>();
    return names.map((name) => {
        const count = (seen.get(name) ?? 0) + 1;
        seen.set(name, count);
        return count === 1 ? name : name.replace(/\.pdf$/, `-${count}.pdf`);
    });
}

export const zipFileName = (list: ZipList, month: string) => `contcave-${list}-documents-${month}.zip`;
