import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage/r2", async () => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  return {
    r2: new S3Client({
      region: "auto",
      endpoint: "https://account.r2.example.com",
      credentials: { accessKeyId: "test-id", secretAccessKey: "test-secret" },
    }),
  };
});

const { presignUpload } = await import("@/lib/storage/presignUpload");
const { planUpload } = await import("@/lib/storage/uploadPolicy");

const USER = "a".repeat(24);
const LISTING = "b".repeat(24);
const image = { filename: "photo.JPG", contentType: "image/jpeg", fileSize: 1_000, folder: "profiles" };

describe("planUpload", () => {
  it("stores files under the uploader's own folder with a random name", () => {
    const plan = planUpload(USER, image);
    expect(plan.key).toMatch(new RegExp(`^users/${USER}/profiles/[a-f0-9]{32}\\.jpg$`));
    expect(plan.isPrivate).toBe(false);
  });

  it.each([
    ["a type that is not allowed", { contentType: "text/html", filename: "page.html" }],
    ["an extension that does not match the type", { filename: "page.html" }],
    ["a folder that climbs out", { folder: "../other" }],
    ["the billing folder", { folder: "billing/invoices" }],
    ["an empty file", { fileSize: 0 }],
    ["a private image outside a damage claim", { access: "private" }],
  ])("rejects %s", (_label, change) => {
    expect(() => planUpload(USER, { ...image, ...change })).toThrow();
  });

  it("reports an oversized file as 413", () => {
    expect(() => planUpload(USER, { ...image, fileSize: 15_000_001 })).toThrow(expect.objectContaining({ status: 413 }));
  });

  it("allows private compliance PDFs", () => {
    const plan = planUpload(USER, {
      filename: "deed.pdf",
      contentType: "application/pdf",
      fileSize: 500,
      folder: `listings/${LISTING}/compliance`,
      access: "private",
    });
    expect(plan).toMatchObject({ isPrivate: true, cacheControl: "private, no-store" });
  });
});

describe("presignUpload", () => {
  it("signs the content type so storage rejects any other", async () => {
    vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "public-bucket");
    const url = new URL(await presignUpload(planUpload(USER, image)));
    vi.unstubAllEnvs();
    const signed = url.searchParams.get("X-Amz-SignedHeaders")?.split(";");
    expect(signed).toEqual(expect.arrayContaining(["content-length", "content-type", "host"]));
  });
});
