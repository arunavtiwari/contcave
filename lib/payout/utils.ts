/**
 * Helper to determine if studio has valid GST registration
 */
export function hasValidGST(paymentDetails: {
    companyName?: string | null;
    gstin?: string | null;
} | null | undefined): boolean {
    return Boolean(
        paymentDetails?.companyName?.trim() &&
        paymentDetails?.gstin?.trim()
    );
}

export type GstOwner = "STUDIO" | "ARKANET";

export function gstOwnerFor(paymentDetails: Parameters<typeof hasValidGST>[0]): GstOwner {
    return hasValidGST(paymentDetails) ? "STUDIO" : "ARKANET";
}
