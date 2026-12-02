import { roundMoney } from "@/lib/money";

/** CGST s.22: registration is needed above ₹20 lakh of aggregate turnover in a financial year. */
const REGISTRATION_THRESHOLD = 2_000_000;
/** ₹10 lakh for suppliers in Manipur (14), Mizoram (15), Nagaland (13) and Tripura (16). */
const SPECIAL_CATEGORY_THRESHOLD = 1_000_000;
const SPECIAL_CATEGORY_STATE_CODES = new Set(["13", "14", "15", "16"]);
/** Plan 8: Finance is warned once payouts reach 80% of the threshold. */
const ALERT_SHARE = 0.8;

/** The registration threshold for a studio state; unknown states use ₹20 lakh. */
export const registrationThresholdFor = (stateCode: string | null) =>
  stateCode && SPECIAL_CATEGORY_STATE_CODES.has(stateCode) ? SPECIAL_CATEGORY_THRESHOLD : REGISTRATION_THRESHOLD;

export type OwnerYearPayouts = {
  ownerId: string;
  ownerName: string;
  /** The PAN or its blind index, once known: owners sharing a PAN are one supplier and add up. */
  pan: string | null;
  stateCodes: Array<string | null>;
  fyPayouts: number;
};

export type RegistrationThresholdAlert = { ownerId: string; ownerName: string; stateCode: string | null; threshold: number; fyPayouts: number };

/**
 * Non-GST owners whose payouts this financial year reached 80% of the registration threshold, per PAN where known and per
 * owner otherwise. The lowest threshold among the supplier's studio states applies. `fyPayouts` is the supplier's total.
 */
export function registrationThresholdAlerts(owners: OwnerYearPayouts[]): RegistrationThresholdAlert[] {
  const suppliers = new Map<string, OwnerYearPayouts[]>();
  for (const owner of owners) {
    const key = owner.pan ? `PAN:${owner.pan}` : `OWNER:${owner.ownerId}`;
    suppliers.set(key, [...(suppliers.get(key) ?? []), owner]);
  }

  return [...suppliers.values()].flatMap((group) => {
    const fyPayouts = roundMoney(group.reduce((sum, owner) => sum + owner.fyPayouts, 0));
    const states = group.flatMap((owner) => owner.stateCodes);
    const stateCode = [...states].sort((a, b) => registrationThresholdFor(a) - registrationThresholdFor(b))[0] ?? null;
    const threshold = registrationThresholdFor(stateCode);
    if (fyPayouts < threshold * ALERT_SHARE) return [];
    return group.map((owner) => ({ ownerId: owner.ownerId, ownerName: owner.ownerName, stateCode, threshold, fyPayouts }));
  }).sort((a, b) => b.fyPayouts / b.threshold - a.fyPayouts / a.threshold);
}
