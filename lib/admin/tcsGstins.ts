import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";
import { GSTIN_PROBLEM_MESSAGES, gstinProblem, normalizeGstin } from "@/lib/invoice/gstin";

export const TCS_GSTINS_SETTING = "finance.tcsGstins";

/** ContCave's TCS registration per state code, as stored in AppSetting; anything malformed is dropped. */
export function readTcsGstins(value: unknown): Record<string, string> {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
        Object.entries(value).flatMap(([stateCode, gstin]) =>
            typeof gstin === "string" && isValidGstStateCode(stateCode) && normalizeGstin(gstin).startsWith(stateCode) ? [[stateCode, normalizeGstin(gstin)]] : []
        )
    );
}

/** Validates the GSTINs typed per state: blanks are cleared, each must be valid and registered in its own state. */
export function tcsGstinErrors(entries: Record<string, string>): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const [stateCode, value] of Object.entries(entries)) {
        const gstin = normalizeGstin(value);
        if (!gstin) continue;
        const problem = gstinProblem(gstin);
        if (problem) errors[stateCode] = GSTIN_PROBLEM_MESSAGES[problem];
        else if (!gstin.startsWith(stateCode)) errors[stateCode] = "GSTIN is from another state";
    }
    return errors;
}

/** One row per state with a saved TCS GSTIN or listed in `stateCodes` (invalid codes skipped), sorted by state name. */
export function tcsGstinStateRows(gstins: Record<string, string>, stateCodes: Array<string | null>) {
    const codes = new Set([...Object.keys(gstins), ...stateCodes.flatMap((code) => (code && isValidGstStateCode(code) ? [code] : []))]);
    return [...codes]
        .map((stateCode) => ({ stateCode, state: gstStateLabel(stateCode), gstin: gstins[stateCode] ?? "" }))
        .sort((a, b) => a.state.localeCompare(b.state));
}

export const cleanTcsGstins = (entries: Record<string, string>) =>
    Object.fromEntries(Object.entries(entries).flatMap(([stateCode, value]) => (normalizeGstin(value) ? [[stateCode, normalizeGstin(value)]] : [])));
