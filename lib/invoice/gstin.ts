import { isValidGstStateCode } from "@/constants/gstStateCodes";

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export type GstinProblem = "format" | "state" | "checksum";

export function normalizeGstin(value: string | null | undefined) {
  return value?.trim().toUpperCase().replace(/\s+/g, "") || "";
}

/** The GSTIN check character (its 15th): GSTN's base-36 weighted checksum of the first 14 characters. */
export function gstinCheckCharacter(first14: string) {
  let sum = 0;
  for (let index = 0; index < 14; index += 1) {
    const product = GSTIN_CHARSET.indexOf(first14[index]) * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARSET[(36 - (sum % 36)) % 36];
}

/** Format and state-code problems only: the check legacy documents used before checksums, which stored GSTINs may fail. */
export function legacyGstinProblem(value: string | null | undefined): Exclude<GstinProblem, "checksum"> | null {
  const gstin = normalizeGstin(value);
  if (!GSTIN_PATTERN.test(gstin)) return "format";
  if (!isValidGstStateCode(gstin.slice(0, 2))) return "state";
  return null;
}

/** Why a GSTIN is invalid (plan section 10: format, state code from the first two digits, checksum), or null when it is valid. */
export function gstinProblem(value: string | null | undefined): GstinProblem | null {
  const problem = legacyGstinProblem(value);
  if (problem) return problem;
  const gstin = normalizeGstin(value);
  return gstinCheckCharacter(gstin) !== gstin[14] ? "checksum" : null;
}

export const isValidGstin = (value: string | null | undefined) => gstinProblem(value) === null;

export const GSTIN_PROBLEM_MESSAGES: Record<GstinProblem, string> = {
  format: "GSTIN is missing or malformed",
  state: "GSTIN has an invalid state code",
  checksum: "GSTIN check digit doesn't match; check it for a typo",
};
