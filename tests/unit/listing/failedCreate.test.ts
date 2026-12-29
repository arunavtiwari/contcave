import { expect, it, vi } from "vitest";

const { dispatchMediaDeletion } = vi.hoisted(() => ({ dispatchMediaDeletion: vi.fn() }));

vi.mock("@/lib/storage/mediaDeletion", () => ({ dispatchMediaDeletion }));
vi.mock("@/lib/prismadb", () => ({
  default: {
    listing: { findUnique: async () => null },
    listingSet: { findMany: async () => [] },
  },
}));

const { ListingService } = await import("@/lib/listing/service");
const { listingSchema } = await import("@/schemas/listing");

const HOST = "a".repeat(24);
const LISTING = "c".repeat(24);
const DEED = `r2-private://users/${HOST}/listings/${LISTING}/compliance/deed.pdf`;

it("keeps the photos for another try when creating a listing fails, and discards only its documents", async () => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL", "https://assets.contcave.com");
  const data = {
    id: LISTING,
    imageSrc: [`https://assets.contcave.com/users/${HOST}/listings/${LISTING}/media/main/one.jpg`],
    verifications: { documents: [{ storageRef: DEED }] },
  };
  vi.spyOn(listingSchema, "safeParse").mockReturnValue({ success: true, data } as never);
  vi.spyOn(ListingService as unknown as { persistNewListing: () => Promise<never> }, "persistNewListing").mockRejectedValue(new Error("database is down"));

  await expect(ListingService.createListing(HOST, {})).rejects.toThrow("database is down");
  expect(dispatchMediaDeletion).toHaveBeenCalledExactlyOnceWith({ refs: [DEED], ownerId: HOST, sourceId: LISTING });
});
