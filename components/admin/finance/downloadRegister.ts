import { toast } from "sonner";

import { getFinanceRegisterAction } from "@/app/actions/adminFinanceActions";
import { downloadCsvSections } from "@/lib/csv";

/** Downloads the month's document register CSV (documents, advances, TCS and TDS sections), optionally for one seller GSTIN. */
export async function downloadRegister(month: string, seller?: string) {
    const result = await getFinanceRegisterAction({ month, seller });
    if (!result.success || !result.data) {
        toast.error(result.error || "Couldn't export the document register");
        return;
    }
    downloadCsvSections(result.data.filename, result.data.sections);
}
