import { FiCheckCircle } from "react-icons/fi";
import { LuCookingPot, LuLightbulb, LuMicrowave, LuRefrigerator } from "react-icons/lu";
import { MdBalcony, MdFaceRetouchingNatural, MdWallpaper } from "react-icons/md";
import { describe, expect, it } from "vitest";

import { AMENITIES, amenityIcon } from "@/constants/amenities";
import { tidyLabel } from "@/lib/strings";

describe("amenityIcon", () => {
    it("uses the known amenity's own icon first", () => {
        const known = AMENITIES[0];
        expect(amenityIcon(` ${known.name.toUpperCase()} `)).toBe(known.icon);
    });

    it("gives owner-typed amenities a matching icon by keyword", () => {
        expect(amenityIcon("Lighting Equipments")).toBe(LuLightbulb);
        expect(amenityIcon("Motorized charts")).toBe(MdWallpaper);
        expect(amenityIcon("Balcony")).toBe(MdBalcony);
        expect(amenityIcon("Pantry")).toBe(LuCookingPot);
        expect(amenityIcon("Refrigerator")).toBe(LuRefrigerator);
        expect(amenityIcon("Microwave")).toBe(LuMicrowave);
        expect(amenityIcon("Makeup Area")).toBe(MdFaceRetouchingNatural);
    });

    it("falls back to a tick only when nothing matches", () => {
        expect(amenityIcon("Something unusual")).toBe(FiCheckCircle);
    });
});

describe("tidyLabel", () => {
    it("puts an owner-typed name in sentence case and tidies spacing", () => {
        expect(tidyLabel("  godox la 200bi ")).toBe("Godox la 200bi");
        expect(tidyLabel("softbox  90 cm")).toBe("Softbox 90 cm");
    });

    it("leaves a name the owner already capitalised exactly as typed", () => {
        expect(tidyLabel("Godox LA200Bi")).toBe("Godox LA200Bi");
        expect(tidyLabel("Motorized charts")).toBe("Motorized charts");
    });
});
