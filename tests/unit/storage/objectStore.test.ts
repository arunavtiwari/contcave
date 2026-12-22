import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const OWNER = "a".repeat(24);
const stored = new Map<string, { body: Buffer; type?: string; cache?: string }>();
let server: Server;
let endpoint: string;

/** The few S3 calls the app makes, answered from memory, so the real client and signed URLs run without a bucket. */
function startObjectStore(): Promise<Server> {
  const store = createServer((request, response) => {
    const url = new URL(request.url!, "http://store");
    const path = decodeURIComponent(url.pathname);
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      if (request.method === "PUT") {
        stored.set(path, { body, type: request.headers["content-type"], cache: request.headers["cache-control"] });
        return response.end();
      }
      if (request.method === "POST" && url.searchParams.has("delete")) {
        for (const [, key] of body.toString().matchAll(/<Key>(.*?)<\/Key>/g)) stored.delete(`${path.replace(/\/$/, "")}/${key}`);
        return response.setHeader("Content-Type", "application/xml").end("<DeleteResult/>");
      }
      const object = stored.get(path);
      if (!object) return response.writeHead(404, { "Content-Type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>");
      return response.setHeader("Content-Type", url.searchParams.get("response-content-type") ?? object.type ?? "").end(object.body);
    });
  });
  return new Promise((resolve) => store.listen(0, "127.0.0.1", () => resolve(store)));
}

vi.mock("@/lib/storage/r2", async () => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  return {
    r2: new S3Client({
      region: "auto",
      endpoint: async () => ({ ...new URL(endpoint), protocol: "http:", hostname: "127.0.0.1", port: Number(new URL(endpoint).port), path: "/" }),
      forcePathStyle: true,
      credentials: { accessKeyId: "id", secretAccessKey: "secret" },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
});

const { presignUpload } = await import("@/lib/storage/presignUpload");
const { planUpload } = await import("@/lib/storage/uploadPolicy");
const { deleteStoredMedia } = await import("@/lib/storage/mediaCleanup");
const { createPrivateDocumentDownloadUrl, readPrivateDocument, uploadPrivateDocument } = await import("@/lib/storage/privateDocuments");

describe("object storage", () => {
  beforeAll(async () => {
    server = await startObjectStore();
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "public-bucket");
    vi.stubEnv("CLOUDFLARE_R2_PRIVATE_BUCKET_NAME", "private-bucket");
    vi.stubEnv("NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL", "https://assets.example.test");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    server.close();
  });

  it("uploads a photo through its signed URL and deletes only the owner's own", async () => {
    const photo = Buffer.from("photo bytes");
    const plan = planUpload(OWNER, { filename: "photo.jpg", contentType: "image/jpeg", fileSize: photo.length, folder: "profiles" });
    const upload = await fetch(await presignUpload(plan), { method: "PUT", headers: { "Content-Type": plan.contentType, "Cache-Control": plan.cacheControl }, body: photo });
    expect(upload.ok).toBe(true);
    const path = `/public-bucket/${plan.key}`;
    expect(stored.get(path)).toEqual({ body: photo, type: "image/jpeg", cache: plan.cacheControl });

    const publicUrl = `https://assets.example.test/${plan.key}`;
    expect(await deleteStoredMedia([publicUrl], ["b".repeat(24)])).toEqual({ deleted: 0, failed: 0 });
    expect(stored.has(path)).toBe(true);
    expect(await deleteStoredMedia([publicUrl], [OWNER])).toEqual({ deleted: 1, failed: 0 });
    expect(stored.has(path)).toBe(false);
  });

  it("keeps invoices in the private bucket and hands them out only through a signed link", async () => {
    const pdf = Buffer.from("%PDF-1.7");
    const key = `users/${OWNER}/billing/invoices/2026-27/a.pdf`;
    const ref = await uploadPrivateDocument({ key, body: pdf });
    expect(stored.get(`/private-bucket/${key}`)).toMatchObject({ cache: "private, no-store", type: "application/pdf" });
    expect(await readPrivateDocument(ref)).toEqual(pdf);
    await expect(readPrivateDocument(ref, 3)).rejects.toThrow("size limit");

    const link = await createPrivateDocumentDownloadUrl(ref, "invoice.pdf");
    expect(new URL(link).searchParams.get("X-Amz-Expires")).toBe("60");
    expect(Buffer.from(await (await fetch(link)).arrayBuffer())).toEqual(pdf);
  });
});
