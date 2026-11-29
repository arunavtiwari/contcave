import "server-only";

import { queueSearchReindex } from "@/lib/search/reindex";

export async function studioChanged(listingId: string): Promise<void> {
    await queueSearchReindex(listingId);
}
