export type ListingStatus = "PENDING" | "VERIFIED" | "REJECTED";

export function listingStatusLabel(status: ListingStatus) {
  if (status === "VERIFIED") return "Approved";
  if (status === "REJECTED") return "Rejected";
  return "Pending";
}

export function listingStatusVariant(status: ListingStatus) {
  if (status === "VERIFIED") return "success" as const;
  if (status === "REJECTED") return "destructive" as const;
  return "warning" as const;
}
