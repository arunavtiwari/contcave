import { FiCheck, FiExternalLink, FiFileText, FiX } from "react-icons/fi";

import type { AdminListingReview } from "@/app/actions/listingActions";
import KycPill from "@/components/admin/listings/KycPill";
import { DetailItem } from "@/components/ui/DetailList";
import Pill from "@/components/ui/Pill";

function detailValue(value: unknown) {
    if (value === null || value === undefined || value === "") return "Not provided";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.length ? value.join(", ") : "Not provided";
    if (typeof value === "object") return JSON.stringify(value, null, 2);
    return String(value);
}

export const Detail = ({ label, value }: { label: string; value: unknown }) => (
    <DetailItem label={label} value={detailValue(value)} className="rounded-xl border border-border bg-muted/30 p-3" />
);

export function DocumentLink({
    href,
    title,
    meta,
}: {
    href?: string;
    title: string;
    meta?: string;
}) {
    if (!href) {
        return (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                <FiFileText className="shrink-0" />
                <span>{title}: not available</span>
            </div>
        );
    }

    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-sm transition hover:border-foreground/30 focus-visible:outline-none focus-visible:border-foreground"
        >
            <span className="flex min-w-0 items-center gap-3">
                <FiFileText className="shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">{title}</span>
                    {meta && <span className="block text-xs text-muted-foreground">{meta}</span>}
                </span>
            </span>
            <FiExternalLink className="shrink-0 text-muted-foreground" />
        </a>
    );
}

export function KycGrid({ listing }: { listing: AdminListingReview }) {
    const user = listing.user;
    const checks = [
        { label: "Email", value: user?.email_verified },
        { label: "Phone", value: user?.phone_verified },
        { label: "Aadhaar OCR", value: user?.aadhaar_verified },
        { label: "Bank", value: user?.bank_verified },
    ];

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                <KycPill verified={Boolean(user?.is_verified)} size="sm" />
                {checks.map((check) => (
                    <Pill
                        key={check.label}
                        label={check.label}
                        icon={check.value ? FiCheck : FiX}
                        variant={check.value ? "success" : "neutral"}
                        size="sm"
                    />
                ))}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <Detail label="Aadhaar last 4" value={user?.aadhaar_last4 ? `**** ${user.aadhaar_last4}` : null} />
                <Detail label="Aadhaar reference" value={user?.aadhaar_ref_id} />
                <Detail label="Bank verified name" value={user?.bank_verified_name} />
                <Detail label="Account holder" value={user?.paymentDetails?.accountHolderName} />
                <Detail label="Bank" value={user?.paymentDetails?.bankName} />
                <Detail label="Account" value={user?.paymentDetails?.accountNumber} />
                <Detail label="IFSC" value={user?.paymentDetails?.ifscCode} />
                <Detail label="GSTIN" value={user?.paymentDetails?.gstin} />
                <Detail label="Company name" value={user?.paymentDetails?.companyName} />
                <Detail label="Company address" value={user?.paymentDetails?.companyAddress} />
                <Detail label="Cashfree vendor" value={user?.paymentDetails?.cashfreeVendorId} />
            </div>
        </div>
    );
}
