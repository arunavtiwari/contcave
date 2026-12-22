import { describe, expect, it } from "vitest";

import type { AdminListingReviewSummary } from "@/app/actions/listingActions";
import { listingsHref, nextListingSort, sortListings } from "@/components/admin/listings/listingsView";

const listing = (id: string, price: number) => ({ id, title: id, price }) as AdminListingReviewSummary;
const ids = (listings: AdminListingReviewSummary[]) => listings.map(({ id }) => id);

describe("admin listings view", () => {
  it("keeps only the filters that are set in the URL", () => {
    expect(listingsHref({ view: "CURATED", status: "ALL", search: "loft", city: "" }, 2, 20)).toBe(
      "/admin/dashboard/listings?view=CURATED&status=ALL&page=2&pageSize=20&q=loft"
    );
  });

  it("cycles a column through ascending, descending and unsorted", () => {
    const ascending = nextListingSort(null, "price");
    const descending = nextListingSort(ascending, "price");
    expect(ascending).toEqual({ field: "price", direction: "asc" });
    expect(descending).toEqual({ field: "price", direction: "desc" });
    expect(nextListingSort(descending, "price")).toBeNull();
  });

  it("sorts by a column of the view and ignores one it doesn't show", () => {
    const rows = [listing("a", 300), listing("b", 100), listing("c", 200)];
    expect(ids(sortListings(rows, "STANDARD", { field: "price", direction: "desc" }))).toEqual(["a", "c", "b"]);
    expect(ids(sortListings(rows, "CURATED", { field: "price", direction: "desc" }))).toEqual(["a", "b", "c"]);
  });
});
