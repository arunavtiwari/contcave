import "server-only";

import { damageProofContentType } from "@/lib/post-booking/damageClaim";
import { createPrivateDocumentDownloadUrl } from "@/lib/storage/privateDocuments";

/** Sends the browser to a short-lived link for the bill or quote behind a damage claim, or null when there is none. */
export async function damageProofDownload(proofDocumentRef: string | null | undefined, bookingId: string): Promise<Response | null> {
  const contentType = proofDocumentRef ? damageProofContentType(proofDocumentRef) : null;
  if (!proofDocumentRef || !contentType) return null;
  const extension = proofDocumentRef.split(".").pop();
  const signedUrl = await createPrivateDocumentDownloadUrl(proofDocumentRef, `damage-proof-${bookingId}.${extension}`, contentType);
  return new Response(null, {
    status: 302,
    headers: { Location: signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
