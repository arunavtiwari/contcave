import "server-only";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { createErrorResponse } from "@/lib/api-utils";
import { generateStatementPDFBlob, type InvoicePDFData } from "@/lib/invoice/pdfBlob";
import { safeDownloadName } from "@/lib/storage/privateDocuments";
import { can } from "@/lib/user/permissions";

type StatementPdf = InvoicePDFData & { documentType: "SETTLEMENT_STATEMENT" };

/** Renders a settlement statement for staff with `documents.view`: inline, or as a download with `?download=1`. */
export async function statementPdfResponse(request: Request, load: () => Promise<{ pdf: StatementPdf; filename: string } | null>) {
    const user = await getCurrentUser();
    if (!user?.id) return createErrorResponse("Authentication required", 401);
    if (!can(user.role, "documents.view")) return createErrorResponse("Not allowed", 403);
    const statement = await load();
    if (!statement) return createErrorResponse("Statement not found", 404);
    const blob = await generateStatementPDFBlob(statement.pdf);
    const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    return new Response(blob, {
        headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `${disposition}; filename="${safeDownloadName(statement.filename)}.pdf"`,
            "Cache-Control": "private, no-store",
        },
    });
}
