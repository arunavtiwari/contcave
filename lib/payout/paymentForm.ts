import { normalizeGstin } from "@/lib/invoice/gstin";

/** The public 2-digit state code stored beside an owner's encrypted GSTIN (`PaymentDetails.gstinStateCode`), or null when there is no GSTIN. */
export function ownerGstinStateCode(gstin: string | null | undefined): string | null {
    return normalizeGstin(gstin).slice(0, 2) || null;
}

const MASKABLE_FIELDS = new Set(["accountNumber", "gstin", "pan"]);
const REQUIRED_FIELDS = ["accountHolderName", "bankName", "accountNumber", "ifscCode"];

const isMasked = (value: string) => value.includes("*");

/** Admin-only payout form field: the studio is over ₹5 crore turnover. */
export const TURNOVER_ABOVE_5CR_FIELD = "turnoverAbove5Cr";

/** Drops values the form shows masked (`****1234`): they mean "unchanged", never a new value. */
export function withoutMaskedFields(fields: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(fields).filter(([key, value]) => !(MASKABLE_FIELDS.has(key) && isMasked(value))));
}

/** Turns the payout form into the fields to save, or throws a message the form can show. */
export function paymentFormFields(form: FormData, isEditing: boolean): Record<string, string> {
    const entered: Record<string, string> = {};
    form.forEach((value, key) => {
        if (key !== "userId" && typeof value === "string") entered[key] = value.trim();
    });
    const fields = withoutMaskedFields(entered);

    const missing = REQUIRED_FIELDS.filter((key) => {
        if (key === "accountNumber" && entered.accountNumber && isMasked(entered.accountNumber)) return false;
        return isEditing ? key in fields && !fields[key] : !fields[key];
    });
    if (missing.length > 0) throw new Error(`Missing or empty required fields: ${missing.join(", ")}`);

    const accountNumber = fields.accountNumber;
    if (accountNumber) {
        if (!/^\d+$/.test(accountNumber)) throw new Error("Account number must contain only digits");
        if (accountNumber.length < 9) throw new Error("Account number must be at least 9 digits");
        if (accountNumber.length > 20) throw new Error("Account number must be 20 digits or less");
    }

    return fields;
}
