import { getPayoutStatement, payoutStatementPdf } from "@/lib/admin/settlementsQuery";
import { statementPdfResponse } from "@/lib/admin/statementPdfResponse";
import { handleRouteError } from "@/lib/api-utils";

export async function GET(request: Request, props: { params: Promise<{ transactionId?: string }> }) {
    try {
        const { transactionId } = await props.params;
        return await statementPdfResponse(request, async () => {
            if (!transactionId || !/^[a-f\d]{24}$/i.test(transactionId)) return null;
            const statement = await getPayoutStatement(transactionId);
            return statement ? { pdf: payoutStatementPdf(statement), filename: `settlement-${statement.bookingId}` } : null;
        });
    } catch (error) {
        return handleRouteError(error, "GET payout settlement statement");
    }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
