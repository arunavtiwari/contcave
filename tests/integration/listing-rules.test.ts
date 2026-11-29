import { describe, expect, it } from "vitest";

import { ListingService } from "@/lib/listing/service";
import { SETS_REQUIRE_PACKAGE_MESSAGE } from "@/schemas/listing";

import { createActiveListingFixture, createStaffUserFixture, createUserFixture, prisma } from "../support/db";

const MAIN_SET = { name: "Main Set", images: [], price: 500 };
const FULL_STUDIO_PACKAGE = {
  title: "Full Studio",
  originalPrice: 6000,
  offeredPrice: 5000,
  features: ["All sets"],
  durationHours: 4,
};

async function pendingListingFixture(suffix: string) {
  const { user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix: `owner-${suffix}` });
  const { user: admin } = await createStaffUserFixture("ADMIN", suffix);
  const listing = await createActiveListingFixture(owner.id, suffix);
  await prisma.listing.update({ where: { id: listing.id }, data: { status: "PENDING", active: false } });
  return { listingId: listing.id, adminId: admin.id };
}

const reviewOf = (id: string) =>
  prisma.listing.findUniqueOrThrow({
    where: { id },
    select: { status: true, active: true, reviewedAt: true, reviewedById: true, rejectionReason: true, archivedAt: true },
  });

describe("listing rules service", () => {
  it("studios with sets must keep at least one package", async () => {
    const suffix = `sets-package-${Date.now()}`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const listing = await createActiveListingFixture(user.id, suffix);

    await expect(
      ListingService.updateListing(user.id, listing.id, { hasSets: true, sets: [MAIN_SET] })
    ).rejects.toThrow(SETS_REQUIRE_PACKAGE_MESSAGE);

    await ListingService.updateListing(user.id, listing.id, {
      hasSets: true,
      sets: [MAIN_SET],
      packages: [FULL_STUDIO_PACKAGE],
    });
    const withSets = await prisma.listing.findUniqueOrThrow({
      where: { id: listing.id },
      select: { hasSets: true, packages: { select: { isActive: true } } },
    });
    expect(withSets.hasSets).toBe(true);
    expect(withSets.packages.filter((pkg) => pkg.isActive)).toHaveLength(1);

    await expect(
      ListingService.updateListing(user.id, listing.id, { packages: [] })
    ).rejects.toThrow(SETS_REQUIRE_PACKAGE_MESSAGE);

    await ListingService.updateListing(user.id, listing.id, { description: "<p>Unrelated edits still save for studios with sets.</p>" });
  });

  it("only ContCave can set the note shown in the booking summary", async () => {
    const suffix = `contcave-note-${Date.now()}`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const listing = await createActiveListingFixture(user.id, suffix);
    const noteOf = async () =>
      (await prisma.listing.findUniqueOrThrow({ where: { id: listing.id }, select: { contcaveNote: true } })).contcaveNote;

    await expect(
      ListingService.updateListing(user.id, listing.id, { contcaveNote: "Owner-written note" })
    ).rejects.toThrow(/only contcave/i);
    expect(await noteOf()).toBeNull();

    await ListingService.updateListing(user.id, listing.id, { contcaveNote: "  Use the basement parking.\nArrive 15 minutes early.  " }, true);
    expect(await noteOf()).toBe("Use the basement parking.\nArrive 15 minutes early.");

    await ListingService.updateListing(user.id, listing.id, { contcaveNote: "   " }, true);
    expect(await noteOf()).toBeNull();
  });

  it("approving a pending listing puts it live and records the reviewer", async () => {
    const { listingId, adminId } = await pendingListingFixture(`approve-${Date.now()}`);
    await ListingService.updateStatus(listingId, "VERIFIED", true, { reviewedById: adminId, rejectionReason: null });

    const reviewed = await reviewOf(listingId);
    expect(reviewed).toMatchObject({ status: "VERIFIED", active: true, reviewedById: adminId, rejectionReason: null });
    expect(reviewed.reviewedAt).toBeInstanceOf(Date);
  });

  it("rejecting a pending listing keeps it offline with the reason", async () => {
    const { listingId, adminId } = await pendingListingFixture(`reject-${Date.now()}`);
    const reason = "Ownership proof is unclear and needs a clearer uploaded PDF.";
    await ListingService.updateStatus(listingId, "REJECTED", false, { reviewedById: adminId, rejectionReason: reason });

    const reviewed = await reviewOf(listingId);
    expect(reviewed).toMatchObject({ status: "REJECTED", active: false, reviewedById: adminId, rejectionReason: reason });
    expect(reviewed.reviewedAt).toBeInstanceOf(Date);
  });

  it("only the owner can delete a listing, which archives it", async () => {
    const suffix = `delete-${Date.now()}`;
    const { user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const { user: stranger } = await createUserFixture({ role: "OWNER", suffix: `stranger-${suffix}` });
    const listing = await createActiveListingFixture(owner.id, suffix);

    await expect(ListingService.deleteListing(stranger.id, listing.id)).rejects.toThrow(/permission denied/i);
    expect((await reviewOf(listing.id)).archivedAt).toBeNull();

    await ListingService.deleteListing(owner.id, listing.id);
    const archived = await reviewOf(listing.id);
    expect(archived.active).toBe(false);
    expect(archived.archivedAt).toBeInstanceOf(Date);
  });
});
