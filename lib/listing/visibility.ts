export type VisibilityFields = { active: boolean; status: string; listingType: string | null };

export const isListingPublic = (listing: VisibilityFields) =>
  listing.active && (listing.status === "VERIFIED" || listing.listingType === "CURATED");
