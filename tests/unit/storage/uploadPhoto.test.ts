import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadToR2 } from "@/lib/storage/upload";

const PUBLIC_URL = "https://assets.example.test/users/u/photo.webp";
const SIGNED_URL = "https://storage.example.test/signed";

const fetchMock = vi.fn();
const calledUrls = () => fetchMock.mock.calls.map(([url]) => url);

function respondWith({ sizes = 200, publicUrl = PUBLIC_URL } = {}) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/upload/presign") return Response.json({ url: SIGNED_URL, publicUrl, objectRef: "r2-private://users/u/bill.pdf" });
    if (url === "/api/upload/photo-sizes") return Response.json({}, { status: sizes });
    return new Response(null, { status: 200 });
  });
}

const file = (name: string, type: string) => new File(["bytes"], name, { type });

describe("uploading a photo", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("creates the sizes once the original is stored", async () => {
    respondWith();
    expect(await uploadToR2([file("photo.webp", "image/webp")], "profiles")).toEqual([PUBLIC_URL]);
    expect(calledUrls()).toEqual(["/api/upload/presign", SIGNED_URL, "/api/upload/photo-sizes"]);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ url: PUBLIC_URL });
  });

  it.each([[504, 2], [429, 1]])("keeps the uploaded photo when creating the sizes fails with %i, asking %i time(s)", async (sizes, asked) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    respondWith({ sizes });
    expect(await uploadToR2([file("photo.webp", "image/webp")])).toEqual([PUBLIC_URL]);
    expect(calledUrls().filter((url) => url === "/api/upload/photo-sizes")).toHaveLength(asked);
    expect(calledUrls()).not.toContain("/api/upload/cleanup");
  });

  it("refuses a file the server can't read as a photo, and removes it from storage", async () => {
    respondWith({ sizes: 422 });
    await expect(uploadToR2([file("photo.jpg", "image/jpeg")])).rejects.toThrow("couldn't be read");
    expect(calledUrls().filter((url) => url === "/api/upload/photo-sizes")).toHaveLength(1);
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({ refs: [PUBLIC_URL] });
  });

  it("skips sizes for videos and private documents", async () => {
    respondWith({ publicUrl: "https://assets.example.test/users/u/tour.mp4" });
    await uploadToR2([file("tour.mp4", "video/mp4")]);
    await uploadToR2([file("bill.pdf", "application/pdf")], undefined, { access: "private" });
    expect(calledUrls()).not.toContain("/api/upload/photo-sizes");
  });
});
