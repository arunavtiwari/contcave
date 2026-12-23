import type { InvoiceDocumentType, PaymentVoucherType } from "@prisma/client";

/** One name per stored document type, used by the Finance tables, the document register and the booking downloads. */
export const DOCUMENT_TYPE_LABELS: Record<InvoiceDocumentType | PaymentVoucherType, string> = {
    CUSTOMER_STUDIO_TAX_INVOICE: "Studio tax invoice",
    CUSTOMER_ARKANET_TAX_INVOICE: "ContCave tax invoice",
    OWNER_MONTHLY_COMMISSION_INVOICE: "Commission invoice",
    OWNER_MONTHLY_BILL_OF_SUPPLY: "Bill of supply",
    OWNER_MONTHLY_SELF_INVOICE: "Self-invoice",
    SUPPLEMENTARY_INVOICE: "Supplementary invoice",
    CREDIT_NOTE: "Credit note",
    RECEIPT_VOUCHER: "Receipt voucher",
    REFUND_VOUCHER: "Refund voucher",
    DAMAGE_RECEIPT: "Damage receipt",
    PAYMENT_VOUCHER: "Payment voucher",
};

export const documentTypeLabel = (value: InvoiceDocumentType | PaymentVoucherType) => DOCUMENT_TYPE_LABELS[value];
