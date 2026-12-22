import { describe, expect, it } from "vitest";

import { movesListing } from "@/lib/listing/location";

const stored = { value: "delhi", display_name: "12 Hauz Khas, Delhi", latlng: [28.55, 77.2] };

describe("movesListing", () => {
  it("ignores edits that keep the same place", () => {
    expect(movesListing({ ...stored, landmark: "Near the lake" }, stored)).toBe(false);
    expect(movesListing({ value: "delhi", display_name: "12 Hauz Khas, Delhi" }, stored)).toBe(false);
  });

  it("notices another address, city or pin", () => {
    expect(movesListing({ ...stored, display_name: "9 Saket, Delhi" }, stored)).toBe(true);
    expect(movesListing({ ...stored, value: "gurugram" }, stored)).toBe(true);
    expect(movesListing({ ...stored, latlng: [28.6, 77.2] }, stored)).toBe(true);
    expect(movesListing(null, stored)).toBe(true);
  });
});
