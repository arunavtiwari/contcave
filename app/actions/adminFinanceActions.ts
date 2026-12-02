"use server";

import { fromZonedTime } from "date-fns-tz";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { gstStateLabel } from "@/constants/gstStateCodes";
import { createAction } from "@/lib/actions-utils";
import { documentTypeLabel } from "@/lib/admin/documentLabels";
import { ZIP_DOCUMENT_CAP, zipCapMessage, type ZipList } from "@/lib/admin/documentZip";
import { allCustomerDocuments, allOwnerDocuments, countCustomerDocuments, countOwnerDocuments, financeFilterOptions, findCustomerDocuments, findOwnerDocuments } from "@/lib/admin/financeDocuments";
import { FINANCE_PATH, type FinanceFilters, parseFinanceFilters } from "@/lib/admin/financeFilters";
import { currentMonthKey, financeMonthOptions, monthLabel, monthPeriod } from "@/lib/admin/financeMonth";
import { financeRegisterSections } from "@/lib/admin/financeRegister";
import { uncheckedOwnersNotice } from "@/lib/admin/gstinMismatch";
import { requirePermission } from "@/lib/admin/guard";
import { creditNoteTargets, issueManualCreditNote, previewManualCreditNote } from "@/lib/admin/manualCreditNote";
import { issueManualCreditNoteSchema, manualCreditNoteSchema } from "@/lib/admin/manualCreditNoteForm";
import { findGstinMismatches, findOwnersMissingPan, findThresholdAlerts, ownerSellerGstins } from "@/lib/admin/ownerTaxChecks";
import { pageSkip } from "@/lib/admin/pagination";
import { allSettlements, findSettlements, monthlyStatements } from "@/lib/admin/settlementsQuery";
import { tcsGstinErrors } from "@/lib/admin/tcsGstins";
import { saveTcsGstins, tcsGstinStates } from "@/lib/admin/tcsGstinSettings";
import { UserFacingError } from "@/lib/errors";
import { getFinancialYear, IST_TIME_ZONE } from "@/lib/invoice/financialYear";
import { InvoiceService } from "@/lib/invoice/service";
import { roundMoney } from "@/lib/money";
import { auditService } from "@/lib/security/audit";
import { can, rolesWith } from "@/lib/user/permissions";
import { objectIdSchema } from "@/schemas/common";

const EXPORT_LIMIT = 5_000;

const paramsSchema = z.object({ params: z.record(z.string(), z.string().max(200)) });

const page = <T>(rows: T[], filters: Pick<FinanceFilters, "page" | "pageSize">) => rows.slice(pageSkip(filters), pageSkip(filters) + filters.pageSize);

const financialYearOf = (month: string) => getFinancialYear(monthPeriod(month).end);

async function tabData(filters: FinanceFilters) {
    switch (filters.tab) {
        case "documents":
            return { kind: "documents" as const, ...(await findCustomerDocuments(filters)) };
        case "ownerDocuments":
            return { kind: "documents" as const, ...(await findOwnerDocuments(filters)) };
        case "settlements":
            return { kind: "settlements" as const, ...(await findSettlements(filters)) };
        case "statements": {
            const statements = await monthlyStatements(filters);
            return { kind: "statements" as const, rows: page(statements, filters), total: statements.length };
        }
        case "gstinMismatch": {
            const { rows, total, unchecked } = await findGstinMismatches({ skip: pageSkip(filters), take: filters.pageSize });
            return { kind: "gstinMismatch" as const, rows, total, notice: uncheckedOwnersNotice(unchecked) };
        }
        case "missingPan":
            return { kind: "missingPan" as const, ...(await findOwnersMissingPan({ skip: pageSkip(filters), take: filters.pageSize })) };
        case "gstThreshold": {
            const rows = await findThresholdAlerts(financialYearOf(filters.month));
            return { kind: "gstThreshold" as const, rows: page(rows, filters), total: rows.length };
        }
    }
}

export type FinanceTabData = Awaited<ReturnType<typeof tabData>>;

/** Everything the Finance page shows for its URL filters. */
export async function getFinancePageData(params: Record<string, string | string[] | undefined>) {
    const user = await requirePermission("documents.view");
    const currentMonth = currentMonthKey();
    const filters = parseFinanceFilters(params, currentMonth);
    const [data, options] = await Promise.all([tabData(filters), financeFilterOptions(filters)]);
    return {
        filters,
        data,
        options,
        financialYear: financialYearOf(filters.month),
        monthOptions: financeMonthOptions(currentMonth).map((value) => ({ value, label: monthLabel(value) })),
        canCreateCreditNotes: can(user.role, "creditNotes.create"),
        canEditOwners: can(user.role, "owners.manage"),
    };
}

/** The current tab's rows for CSV export (at most 5,000). */
export const getFinanceCsvAction = createAction(
    paramsSchema,
    { requireAuth: true, allowedRoles: rolesWith("documents.view") },
    async ({ params }) => {
        const filters = parseFinanceFilters(params, currentMonthKey());
        const name = `contcave-${filters.tab}-${filters.month}.csv`;
        switch (filters.tab) {
            case "documents":
            case "ownerDocuments": {
                const rows = filters.tab === "documents" ? await allCustomerDocuments(filters, EXPORT_LIMIT) : await allOwnerDocuments(filters, EXPORT_LIMIT);
                return {
                    filename: name,
                    rows: rows.map((row) => ({
                        documentNumber: row.number,
                        type: documentTypeLabel(row.documentType),
                        issuedAt: row.issuedAt ?? "",
                        bookingId: row.bookingId ?? "",
                        recipient: row.partyName,
                        studio: row.studioName ?? "",
                        owner: row.ownerName ?? "",
                        seller: row.sellerName ?? "",
                        sellerGstin: row.sellerGstin ?? "",
                        total: row.total,
                        status: row.status,
                    })),
                };
            }
            case "settlements": {
                const rows = await allSettlements(filters, EXPORT_LIMIT);
                return {
                    filename: name,
                    rows: rows.map((row) => ({
                        bookingId: row.bookingId,
                        owner: row.ownerName,
                        studio: row.studioName,
                        paidAt: row.paidAt ?? "",
                        dueAt: row.dueAt ?? "",
                        reference: row.reference,
                        settledOutsideContCave: row.settledOutside ? "Yes" : "",
                        bookingValue: row.bookingValue,
                        gst: row.gst,
                        commission: row.commission,
                        commissionGst: row.commissionGst,
                        tcs: row.tcs,
                        tds: row.tds,
                        recovery: row.recovery,
                        netPaid: row.netPaid,
                    })),
                };
            }
            case "statements": {
                const rows = await monthlyStatements(filters);
                return {
                    filename: name,
                    rows: rows.map((row) => ({
                        owner: row.ownerName,
                        payouts: row.payouts.length,
                        bookingValue: row.bookingValue,
                        gst: row.gst,
                        commission: row.commission,
                        commissionGst: row.commissionGst,
                        tcs: row.tcs,
                        tds: row.tds,
                        recovery: row.recovery,
                        netPaid: row.netPaid,
                        commissionInvoices: row.commissionInvoices.map((invoice) => invoice.number).join(" "),
                        invoiceCommission: row.commissionInvoices.length ? roundMoney(row.commissionInvoices.reduce((total, invoice) => total + invoice.taxableValue, 0)) : "",
                        difference: row.commissionDifference ?? "",
                    })),
                };
            }
            case "gstinMismatch": {
                const { rows, unchecked } = await findGstinMismatches({ skip: 0, take: EXPORT_LIMIT });
                return { filename: name, rows, notice: uncheckedOwnersNotice(unchecked) };
            }
            case "missingPan":
                return { filename: name, rows: (await findOwnersMissingPan({ skip: 0, take: EXPORT_LIMIT })).rows };
            case "gstThreshold":
                return { filename: name, rows: (await findThresholdAlerts(financialYearOf(filters.month))).map((row) => ({ ...row, fyPayouts: roundMoney(row.fyPayouts) })) };
        }
    }
);

/** How many PDFs a ZIP of the filtered list would hold, and the message when that is over the cap. */
export const getFinanceZipCountAction = createAction(
    paramsSchema.extend({ list: z.enum(["customer", "owner"]) }),
    { requireAuth: true, allowedRoles: rolesWith("documents.view") },
    async ({ params, list }: { params: Record<string, string>; list: ZipList }) => {
        const filters = parseFinanceFilters(params, currentMonthKey());
        const count = list === "customer" ? await countCustomerDocuments(filters) : await countOwnerDocuments(filters);
        return { count, overCap: count > ZIP_DOCUMENT_CAP, message: count > ZIP_DOCUMENT_CAP ? zipCapMessage(count) : null };
    }
);

/** The month's document register with its GSTR-1 table 11, TCS and TDS sections, optionally for one seller GSTIN. */
export const getFinanceRegisterAction = createAction(
    z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), seller: z.string().regex(/^[0-9A-Z]{15}$/).optional() }),
    { requireAuth: true, allowedRoles: rolesWith("documents.view") },
    async ({ month, seller }) => ({
        filename: `contcave-document-register-${month}${seller ? `-${seller}` : ""}.csv`,
        sections: await financeRegisterSections(month, seller),
    })
);

/** The GSTINs an owner sells under: the current one on file and every seller GSTIN stamped on their V2 bookings. */
export const getOwnerSellerGstinsAction = createAction(
    z.object({ ownerId: z.string().regex(/^[a-f\d]{24}$/i) }),
    { requireAuth: true, allowedRoles: rolesWith("owners.manage") },
    async ({ ownerId }) => await ownerSellerGstins(ownerId)
);

const creditNoteRoles ={ requireAuth: true, allowedRoles: rolesWith("creditNotes.create") } as const;

export const getCreditNoteTargetsAction = createAction(
    z.object({ bookingId: z.string().trim().min(3, "Enter a booking ID").max(40) }),
    creditNoteRoles,
    async ({ bookingId }) => await creditNoteTargets(bookingId)
);

export const previewManualCreditNoteAction = createAction(manualCreditNoteSchema, creditNoteRoles, async (input) => await previewManualCreditNote(input));

export const issueManualCreditNoteAction = createAction(issueManualCreditNoteSchema, creditNoteRoles, async (input, { user }) => {
    const result = await issueManualCreditNote(input, user.id);
    revalidatePath(FINANCE_PATH);
    return result;
});

/** Records that a business customer reversed its input credit on a credit note; its tax reduction counts in the month it is recorded (plan 15, correction 2). */
export const recordRecipientReversalAction = createAction(
    z.object({ invoiceId: objectIdSchema, reversedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date the customer reversed its credit") }),
    creditNoteRoles,
    async ({ invoiceId, reversedOn }, { user }) => {
        const reversedAt = fromZonedTime(`${reversedOn}T00:00:00`, IST_TIME_ZONE);
        const note = await InvoiceService.recordRecipientReversal(invoiceId, reversedAt);
        await auditService.log({
            userId: user.id,
            action: "CREDIT_NOTE_REVERSAL_RECORDED",
            resource: "Invoice",
            resourceId: note.id,
            metadata: { invoiceNumber: note.invoiceNumber, reversedAt: reversedAt.toISOString(), recordedAt: note.reversalRecordedAt?.toISOString() },
        });
        revalidatePath(FINANCE_PATH);
        return { invoiceNumber: note.invoiceNumber };
    }
);

const tcsGstinRoles = { requireAuth: true, allowedRoles: rolesWith("owners.manage") } as const;

/** ContCave's TCS GSTIN per state, for every studio's state and every state a GST studio's GSTIN is registered in. */
export const getTcsGstinsAction = createAction(z.object({}), tcsGstinRoles, async () => await tcsGstinStates());

export const saveTcsGstinsAction = createAction(
    z.object({ gstins: z.record(z.string().regex(/^\d{2}$/), z.string().max(20)) }),
    tcsGstinRoles,
    async ({ gstins }, { user }) => {
        const [error] = Object.entries(tcsGstinErrors(gstins));
        if (error) throw new UserFacingError(`${gstStateLabel(error[0])}: ${error[1]}`);
        await saveTcsGstins(gstins, user.id);
        revalidatePath(FINANCE_PATH);
        return await tcsGstinStates();
    }
);
