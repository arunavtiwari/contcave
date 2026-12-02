import "server-only";

import { UserFacingError } from "@/lib/errors";
import { recipientReversalProblem } from "@/lib/invoice/creditNote";
import { InvoiceService } from "@/lib/invoice/service";
import prisma from "@/lib/prismadb";

/**
 * Records a business customer's input-credit reversal on a credit note. The reversal counts in GSTR-1 for the month it is
 * recorded (`reversalRecordedAt = now`), so a backdated date never changes a month already filed; the customer's own
 * date is kept beside it (`recipientReversedAt`) for display.
 */
export async function recordRecipientReversal(invoiceId: string, reversedAt: Date, now = new Date()) {
    const note = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        select: { documentType: true, issuedAt: true, pendingRecipientReversal: true, reversalRecordedAt: true },
    });
    if (!note || note.documentType !== "CREDIT_NOTE") throw new UserFacingError("Credit note not found", 404);
    const problem = recipientReversalProblem(note, reversedAt, now);
    if (problem) throw new UserFacingError(problem);
    const recorded = await InvoiceService.recordRecipientReversal(invoiceId, now);
    return await prisma.invoice.update({ where: { id: recorded.id }, data: { recipientReversedAt: reversedAt } });
}
