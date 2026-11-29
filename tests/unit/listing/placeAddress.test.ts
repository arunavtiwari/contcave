import { describe, expect, it } from "vitest";

import { placeAddress } from "@/lib/listing/locality";

describe("placeAddress", () => {
    it("keeps the suggestion the host picked", () => {
        expect(placeAddress({
            description: "Hauz Khas Village, Deer Park, Hauz Khas, New Delhi, Delhi, India",
            name: "Hauz Khas Village",
            formattedAddress: "H54V+2C7, Deer Park, Hauz Khas, New Delhi, Delhi 110016, India",
        })).toBe("Hauz Khas Village, Deer Park, Hauz Khas, New Delhi, Delhi, India");
    });

    it("drops a leading plus code and names the place when there is no suggestion text", () => {
        expect(placeAddress({
            name: "Hauz Khas Village",
            formattedAddress: "H54V+2C7, Deer Park, Hauz Khas, New Delhi, Delhi 110016, India",
        })).toBe("Hauz Khas Village, Deer Park, Hauz Khas, New Delhi, Delhi 110016, India");
    });

    it("does not repeat a name the address already starts with", () => {
        expect(placeAddress({ name: "Shahpur Jat", formattedAddress: "Shahpur Jat, New Delhi, Delhi, India" }))
            .toBe("Shahpur Jat, New Delhi, Delhi, India");
        expect(placeAddress({ name: "H54V+2C7", formattedAddress: "H54V+2C7, New Delhi, India" })).toBe("New Delhi, India");
        expect(placeAddress({ name: "Studio 9" })).toBe("Studio 9");
        expect(placeAddress({})).toBe("");
    });
});
