"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { recordRecipientReversalAction } from "@/app/actions/adminFinanceActions";
import Modal from "@/components/modals/Modal";
import Input from "@/components/ui/Input";
import type { FinanceDocumentRow } from "@/lib/admin/financeDocuments";
import { IST_TIME_ZONE } from "@/lib/invoice/financialYear";

const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: IST_TIME_ZONE }).format(new Date());

/** Records the date a business customer reversed its input credit on a credit note; its tax reduction counts from then. */
export default function RecordReversalModal({ document, onClose }: { document: FinanceDocumentRow; onClose: () => void }) {
    const router = useRouter();
    const [reversedOn, setReversedOn] = useState(todayInIndia);
    const [isPending, startTransition] = useTransition();

    const submit = () => startTransition(async () => {
        const res = await recordRecipientReversalAction({ invoiceId: document.id, reversedOn });
        if (!res.success) {
            toast.error(res.error || "Couldn't record the reversal");
            return;
        }
        toast.success(`Reversal recorded for ${document.number}`);
        router.refresh();
        onClose();
    });

    return (
        <Modal
            isOpen
            onCloseAction={onClose}
            title="Record the customer's reversal"
            customWidth="md:w-[480px]"
            customHeight="h-fit max-h-[90vh]"
            body={(
                <div className="flex flex-col gap-4">
                    <p className="text-base text-foreground">
                        {document.partyName} must reverse the input tax credit on {document.number} before it reduces the seller&apos;s GST. The register counts the reduction in the month of this date.
                    </p>
                    <Input
                        id="reversal-date"
                        label="Date the customer reversed its credit"
                        type="date"
                        max={todayInIndia()}
                        value={reversedOn}
                        onChange={(event) => setReversedOn(event.target.value)}
                        disabled={isPending}
                    />
                </div>
            )}
            actionLabel="Record reversal"
            onSubmitAction={submit}
            actionDisabled={!reversedOn}
            isLoading={isPending}
            disabled={isPending}
            secondaryActionLabel="Cancel"
            secondaryActionAction={onClose}
        />
    );
}
