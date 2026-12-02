import { describe, expect, it } from "vitest";

import { registrationThresholdAlerts, registrationThresholdFor } from "@/lib/payout/registrationThreshold";

const owner = (ownerId: string, fyPayouts: number, stateCodes: Array<string | null> = ["09"], pan: string | null = null) =>
  ({ ownerId, ownerName: `Owner ${ownerId}`, pan, stateCodes, fyPayouts });

describe("₹20 lakh registration alert (plan 8)", () => {
  it("uses ₹10 lakh in Manipur, Mizoram, Nagaland and Tripura and ₹20 lakh elsewhere", () => {
    expect(["13", "14", "15", "16"].map(registrationThresholdFor)).toEqual([1_000_000, 1_000_000, 1_000_000, 1_000_000]);
    expect(registrationThresholdFor("09")).toBe(2_000_000);
    expect(registrationThresholdFor(null)).toBe(2_000_000);
  });

  it("alerts at 80% of the threshold and not below", () => {
    expect(registrationThresholdAlerts([owner("a", 1_600_000), owner("b", 1_599_999.99)])).toEqual([
      { ownerId: "a", ownerName: "Owner a", stateCode: "09", threshold: 2_000_000, fyPayouts: 1_600_000 },
    ]);
  });

  it("applies the lower threshold when any of the owner's studios is in a special-category state", () => {
    expect(registrationThresholdAlerts([owner("a", 850_000, ["09", "14"])])).toEqual([
      { ownerId: "a", ownerName: "Owner a", stateCode: "14", threshold: 1_000_000, fyPayouts: 850_000 },
    ]);
  });

  it("adds up owners with the same PAN, highest share of the threshold first", () => {
    const alerts = registrationThresholdAlerts([owner("a", 900_000, ["09"], "ABCPE1234F"), owner("b", 800_000, ["29"], "ABCPE1234F"), owner("c", 1_900_000)]);
    expect(alerts.map((alert) => [alert.ownerId, alert.fyPayouts])).toEqual([["c", 1_900_000], ["a", 1_700_000], ["b", 1_700_000]]);
  });
});
