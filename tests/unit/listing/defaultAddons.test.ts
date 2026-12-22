import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { addonImage, DEFAULT_ADDONS } from "@/lib/listing/defaultAddons";

describe("addonImage", () => {
  it("has our own artwork for every standard add-on", () => {
    for (const addon of DEFAULT_ADDONS) expect(existsSync(`public${addonImage(addon)}`), addon.name).toBe(true);
  });

  it("replaces the shop photos older listings saved", () => {
    expect(addonImage({ name: "Video Light", imageUrl: "https://m.media-amazon.com/images/I/x.jpg" })).toBe("/images/addons/video-light.svg");
    expect(addonImage({ name: "Fog machine", imageUrl: "https://encrypted-tbn0.gstatic.com/images?q=x" })).toBe("");
  });

  it("keeps a host's own photo", () => {
    const imageUrl = "https://assets.contcave.com/listings/1/addons/2/light.webp";
    expect(addonImage({ name: "Video Light", imageUrl })).toBe(imageUrl);
  });
});
