import { afterEach, describe, expect, it, vi } from "vitest";

import loader from "@/lib/cloudflare-image-loader";

afterEach(() => vi.unstubAllEnvs());

const PARAMS = "width=640,quality=75,format=auto,fit=cover,onerror=redirect";

describe("cloudflareImageLoader", () => {
    it("resizes CDN images", () => {
        expect(loader({ src: "https://assets.contcave.com/a/b.jpg", width: 640 })).toBe(
            `https://assets.contcave.com/cdn-cgi/image/${PARAMS}/a/b.jpg`
        );
    });

    it("resizes site images only where the site is behind Cloudflare", () => {
        const src = "/images/blogs/studio.png";
        expect(loader({ src, width: 640 })).toBe(`${src}?w=640&q=75`);
        vi.stubEnv("LOCAL_IMAGE_ORIGIN", "https://contcave.com");
        expect(loader({ src, width: 640 })).toBe(`https://contcave.com/cdn-cgi/image/${PARAMS}${src}`);
        expect(loader({ src: "/assets/edit.svg", width: 640 })).toBe("/assets/edit.svg?w=640&q=75");
    });
});
