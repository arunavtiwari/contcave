import { downloadZip } from "client-zip";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { uniqueEntryNames, ZIP_DOCUMENT_CAP, zipCapMessage, zipEntryName, zipFileName } from "@/lib/admin/documentZip";
import { allCustomerDocuments, allOwnerDocuments } from "@/lib/admin/financeDocuments";
import { parseFinanceFilters } from "@/lib/admin/financeFilters";
import { currentMonthKey } from "@/lib/admin/financeMonth";
import { createErrorResponse, handleRouteError } from "@/lib/api-utils";
import { privateDocumentKey, readPrivateDocument, safeDownloadName } from "@/lib/storage/privateDocuments";
import { can } from "@/lib/user/permissions";

/** Streams the filtered customer or owner documents' PDFs from private storage as one ZIP, one file at a time. */
export async function GET(request: Request) {
    try {
        const user = await getCurrentUser();
        if (!user?.id) return createErrorResponse("Authentication required", 401);
        if (!can(user.role, "documents.view")) return createErrorResponse("Not allowed", 403);

        const url = new URL(request.url);
        const list = url.searchParams.get("list") === "owner" ? "owner" : "customer";
        const filters = parseFinanceFilters(Object.fromEntries(url.searchParams), currentMonthKey());
        const rows = list === "owner" ? await allOwnerDocuments(filters, ZIP_DOCUMENT_CAP + 1) : await allCustomerDocuments(filters, ZIP_DOCUMENT_CAP + 1);
        if (rows.length > ZIP_DOCUMENT_CAP) return createErrorResponse(zipCapMessage(rows.length), 413);

        const stored = rows.filter((row) => privateDocumentKey(row.storageRef));
        const skipped = rows.filter((row) => !stored.includes(row));
        const names = uniqueEntryNames(stored.map((row) => zipEntryName({ number: row.number, issuedAt: row.issuedAt ? new Date(row.issuedAt) : null })));

        async function* entries() {
            for (const [index, row] of stored.entries()) {
                const pdf = await readPrivateDocument(row.storageRef).catch((error: unknown) => {
                    console.error("[FinanceZip] PDF could not be read", { documentId: row.id, error });
                    return null;
                });
                if (!pdf) {
                    skipped.push(row);
                    continue;
                }
                yield { name: names[index], input: new Uint8Array(pdf), lastModified: row.issuedAt ? new Date(row.issuedAt) : new Date() };
            }
            if (skipped.length > 0) {
                yield { name: "not-included.txt", input: `No readable PDF for:\n${skipped.map((row) => row.number).join("\n")}\n`, lastModified: new Date() };
            }
        }

        const zip = downloadZip(entries());
        return new Response(zip.body, {
            headers: {
                "Content-Type": "application/zip",
                "Content-Disposition": `attachment; filename="${safeDownloadName(zipFileName(list, filters.month))}"`,
                "Cache-Control": "private, no-store",
            },
        });
    } catch (error) {
        return handleRouteError(error, "GET finance documents ZIP");
    }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
