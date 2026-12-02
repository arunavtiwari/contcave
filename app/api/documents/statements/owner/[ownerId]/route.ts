import { currentMonthKey, resolveFinanceMonth } from "@/lib/admin/financeMonth";
import { getMonthlyStatement, monthlyStatementPdf } from "@/lib/admin/settlementsQuery";
import { statementPdfResponse } from "@/lib/admin/statementPdfResponse";
import { handleRouteError } from "@/lib/api-utils";

export async function GET(request: Request, props: { params: Promise<{ ownerId?: string }> }) {
    try {
        const { ownerId } = await props.params;
        const month = resolveFinanceMonth(new URL(request.url).searchParams.get("month"), currentMonthKey());
        return await statementPdfResponse(request, async () => {
            if (!ownerId || !/^[a-f\d]{24}$/i.test(ownerId)) return null;
            const statement = await getMonthlyStatement(ownerId, month);
            return statement ? { pdf: monthlyStatementPdf(statement, month), filename: `settlement-${month}-${statement.ownerName}` } : null;
        });
    } catch (error) {
        return handleRouteError(error, "GET monthly settlement statement");
    }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
