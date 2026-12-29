import { afterEach, describe, expect, it, vi } from "vitest";

import loader, { cloudflareShareImage } from "@/lib/cloudflare-image-loader";

afterEach(() => vi.unstubAllEnvs());

const PARAMS = "width=640,quality=75,format=auto,fit=cover,onerror=redirect";

describe("cloudflareImageLoader", () => {
    it("serves stored photos in their fixed sizes, without Cloudflare resizing", () => {
        const photo = "https://assets.contcave.com/a/b.jpg";
        expect(loader({ src: photo, width: 640 })).toBe(`${photo}.w640.webp`);
        expect(loader({ src: "https://assets.contcave.com/a/b.gif", width: 640 })).toBe("https://assets.contcave.com/a/b.gif");
    });

    it("keeps share images in a format every app can preview", () => {
        expect(cloudflareShareImage("https://assets.contcave.com/a/b.jpg")).toBe(
            `https://assets.contcave.com/cdn-cgi/image/${PARAMS.replace("640", "1080")}/a/b.jpg`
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
