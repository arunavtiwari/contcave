import { FiDownload, FiEye } from "react-icons/fi";

import type { AdminBookingRow, AdminDocumentRow } from "@/app/actions/adminBookingActions";
import Button from "@/components/ui/Button";
import Pill from "@/components/ui/Pill";
import Tooltip from "@/components/ui/Tooltip";

export function PdfActions({ href, label, size }: { href: string; label: string; size?: "sm" }) {
  return (
    <>
      <Button
        href={href}
        target="_blank"
        icon={FiEye}
        isIconOnly
        outline
        size={size}
        aria-label={`View ${label} PDF`}
        tooltip={`View ${label} PDF`}
      />
      <Button
        href={`${href}?download=1`}
        icon={FiDownload}
        isIconOnly
        outline
        size={size}
        aria-label={`Download ${label} PDF`}
        tooltip={`Download ${label} PDF`}
      />
    </>
  );
}

export function bookingStatus(booking: AdminBookingRow) {
  if (booking.lifecycleStatus === "CONFIRMED") {
    return { label: "Confirmed", variant: "success" as const };
  }
  if (booking.lifecycleStatus === "CHECKED_IN") {
    return { label: "Checked in", variant: "success" as const };
  }
  if (booking.lifecycleStatus === "COMPLETED") {
    return { label: "Completed", variant: "success" as const };
  }
  if (booking.lifecycleStatus === "CANCELLED") {
    return { label: "Cancelled", variant: "destructive" as const };
  }
  if (booking.lifecycleStatus === "REFUNDED") {
    return { label: "Refunded", variant: "destructive" as const };
  }
  if (booking.lifecycleStatus === "PARTIALLY_REFUNDED") {
    return { label: "Partially refunded", variant: "warning" as const };
  }
  if (booking.lifecycleStatus === "NO_SHOW") {
    return { label: "No show", variant: "destructive" as const };
  }

  if (booking.lifecycleStatus === "PENDING_APPROVAL") {
    if (booking.paymentStatus === "SUCCESS") {
      return { label: "Paid pending approval", variant: "warning" as const };
    }
    if (booking.paymentStatus === "FAILED") {
      return { label: "Payment failed", variant: "destructive" as const };
    }
    if (booking.paymentStatus === "NO_PAYMENT") {
      return { label: "Payment missing", variant: "secondary" as const };
    }
    return { label: "Payment pending", variant: "warning" as const };
  }

  if (booking.paymentStatus === "FAILED") return { label: "Payment failed", variant: "destructive" as const };
  if (booking.paymentStatus === "SUCCESS") return { label: "Paid", variant: "success" as const };
  if (booking.paymentStatus === "NO_PAYMENT") return { label: "Payment missing", variant: "secondary" as const };
  return { label: "Payment pending", variant: "warning" as const };
}

export function documentDelivery(document: { emailSentAt?: string | null; status: string }) {
  if (document.emailSentAt) return { label: "Sent", variant: "success" as const };
  if (document.status === "EMAIL_FAILED" || document.status === "DELIVERY_BLOCKED") return { label: "Failed", variant: "destructive" as const };
  if (document.status === "RETRYING") return { label: "Retrying", variant: "warning" as const };
  return { label: "Queued", variant: "warning" as const };
}

const DOCUMENT_TYPE_LABELS: Record<AdminDocumentRow["documentType"], string> = {
  CUSTOMER_STUDIO_TAX_INVOICE: "Customer studio tax invoice",
  CUSTOMER_ARKANET_TAX_INVOICE: "Customer Arkanet tax invoice",
  OWNER_MONTHLY_COMMISSION_INVOICE: "Owner commission invoice",
  OWNER_MONTHLY_BILL_OF_SUPPLY: "Owner bill of supply",
  SUPPLEMENTARY_INVOICE: "Supplementary invoice",
  CREDIT_NOTE: "Credit note",
  RECEIPT_VOUCHER: "Receipt voucher",
  REFUND_VOUCHER: "Refund voucher",
  DAMAGE_RECEIPT: "Damage receipt",
};

export const documentTypeLabel = (value: AdminDocumentRow["documentType"]) => DOCUMENT_TYPE_LABELS[value];

export function MutedDash({ title = "Unavailable" }: { title?: string }) {
  return (
    <Tooltip content={title}>
      <span className="cursor-default text-muted-foreground">
        -
      </span>
    </Tooltip>
  );
}

export function CompactPill({
  label,
  variant,
  title,
}: {
  label: React.ReactNode;
  variant: React.ComponentProps<typeof Pill>["variant"];
  title?: string;
}) {
  const pill = (
    <Pill
      label={<span className="whitespace-nowrap">{label}</span>}
      variant={variant}
      size="xs"
      className="tracking-normal"
    />
  );
  if (title) {
    return <Tooltip content={title}>{pill}</Tooltip>;
  }
  return pill;
}
