import { z } from "zod";

import { IST_OFFSET_MS } from "@/lib/invoice/financialYear";

export const FINANCE_MONTH_COUNT = 24;

const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const parts = (key: string) => key.split("-").map(Number) as [number, number];

export function shiftMonth(key: string, delta: number): string {
    const [year, month] = parts(key);
    const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
    return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const financeMonthOptions = (currentKey: string) =>
    Array.from({ length: FINANCE_MONTH_COUNT }, (_, index) => shiftMonth(currentKey, -index));

export function resolveFinanceMonth(requested: unknown, currentKey: string): string {
    const parsed = monthKeySchema.safeParse(requested);
    return parsed.success && financeMonthOptions(currentKey).includes(parsed.data) ? parsed.data : shiftMonth(currentKey, -1);
}

export const isMonthClosed = (key: string, currentKey: string) => key < currentKey;

export function referenceInFollowingMonth(key: string): Date {
    const [year, month] = parts(key);
    return new Date(Date.UTC(year, month, 1, 12));
}

/** "YYYY-MM" of the IST month containing `now`. */
export const currentMonthKey = (now = new Date()) => new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 7);

/** First and last instant of an IST calendar month. */
export function monthPeriod(key: string): { start: Date; end: Date } {
    const [year, month] = parts(key);
    return {
        start: new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MS),
        end: new Date(Date.UTC(year, month, 1) - IST_OFFSET_MS - 1),
    };
}

export function monthLabel(key: string): string {
    const [year, month] = parts(key);
    return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}
