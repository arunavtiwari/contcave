export type ListingDraft = {
  listingId: string;
  step: string;
  values: Record<string, unknown>;
  revision: number;
};

export type ListingDraftSummary = { title: string; locationValue: string; cover: string | null };
