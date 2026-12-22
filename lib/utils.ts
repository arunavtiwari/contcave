import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

type ClickLike = { defaultPrevented: boolean; button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

export const isPlainClick = (event: ClickLike) =>
    !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Generates a collision-resistant, human-readable 8-character Enterprise Booking ID.
 * Excludes confusing characters like 0, O, 1, and I for premium user experience.
 */
export function generateBookingId(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const randomBytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
    const result = Array.from(randomBytes, (byte) => chars.charAt(byte % chars.length)).join("");
    return "BKG-" + result;
}

/**
 * Returns the base URL of the application.
 */
export function getBaseUrl(): string {
    if (typeof window !== "undefined") {
        return window.location.origin;
    }

    // A preview deployment must validate against its own host, not the production APP_URL.
    if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
        return `https://${process.env.VERCEL_URL}`;
    }

    if (process.env.APP_URL) {
        return process.env.APP_URL.replace(/\/$/, "");
    }

    const vercelHost = process.env.VERCEL_ENV === "production"
        ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
        : process.env.VERCEL_URL;
    if (vercelHost) {
        return `https://${vercelHost}`;
    }

    return "http://localhost:3000";
}

export function getValidatedBaseUrl(): string {
    let parsed: URL;
    try {
        parsed = new URL(getBaseUrl());
    } catch {
        throw new Error("Application URL is not configured correctly");
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Application URL must use HTTP or HTTPS");
    }
    if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
        throw new Error("Application URL must use HTTPS in production");
    }

    return parsed.origin;
}

/**
 * Formats a date using en-IN locale and Asia/Kolkata timezone.
 */
export function formatISTDate(
    date: Date | string | number | undefined | null,
    options: Intl.DateTimeFormatOptions = {
        day: "numeric",
        month: "long",
        year: "numeric",
    }
): string {
    if (!date) return "—";
    return new Date(date).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        ...options,
    });
}

/**
 * Formats a date/time using en-IN locale and Asia/Kolkata timezone.
 */
export function formatISTDateTime(
    date: Date | string | number | undefined | null,
    options: Intl.DateTimeFormatOptions = {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }
): string {
    if (!date) return "—";
    return new Date(date).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        ...options,
    });
}

const NUMBER_FORMAT = new Intl.NumberFormat("en-IN");

export const formatNumber = (value: number) => NUMBER_FORMAT.format(value);

const PERCENT_FORMAT = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 });

export const formatPercent = (ratio: number) => PERCENT_FORMAT.format(ratio);

const USD_FORMAT = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

export const formatUSD = (amount: number) => USD_FORMAT.format(amount);

export const isVideoUrl = (url: string) => /\.(mp4|webm|mov)$/i.test(url);

/**
 * Formats a number as Indian Rupees (INR) using en-IN locale. Whole amounts show no
 * decimals (₹1,000); amounts with paise, such as GST-inclusive totals, show two (₹1,181.18).
 */
export function formatINR(amount: number): string {
    const hasPaise = Math.round(amount * 100) % 100 !== 0;
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: hasPaise ? 2 : 0,
        maximumFractionDigits: hasPaise ? 2 : 0,
    }).format(amount);
}

const SHORT_DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** Compact date for tables and lists: "29 Nov 2026". */
export const formatShortDate = (date: Date | string | number | undefined | null) => formatISTDate(date, SHORT_DATE);

/** Compact date and time for tables and lists: "29 Nov 2026, 4:30 pm". */
export const formatShortDateTime = (date: Date | string | number | undefined | null) =>
    formatISTDateTime(date, { ...SHORT_DATE, hour: "numeric", minute: "2-digit", hour12: true });

/** A stored status code as sentence-case UI text: "DELIVERY_BLOCKED" → "Delivery blocked". */
export const formatStatus = (status: string) => {
    const words = status.replaceAll("_", " ").toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Formats a time using en-IN locale and Asia/Kolkata timezone.
 */
export function formatISTTime(
    date: Date | string | number | undefined | null,
    options: Intl.DateTimeFormatOptions = {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }
): string {
    if (!date) return "—";
    return new Date(date).toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        ...options,
    });
}
