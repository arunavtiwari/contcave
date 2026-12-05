"use client";

import { useCallback, useState } from "react";

import { type AdminBookingDetail, type AdminBookingPayment, type AdminBookingRow, adminCancelBookingAction, getAdminCancellationQuoteAction } from "@/app/actions/adminBookingActions";
import RefundBookingModal from "@/components/admin/bookings/RefundBookingModal";
import { bookingStatus, CompactPill, MutedDash, PdfActions } from "@/components/admin/bookings/shared";
import PayoutBreakdownTable from "@/components/admin/PayoutBreakdownTable";
import CancelBookingModal from "@/components/modals/CancelBookingModal";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import { DetailItem, DetailLabel, DetailSection } from "@/components/ui/DetailList";
import Skeleton from "@/components/ui/Skeleton";
import Tooltip from "@/components/ui/Tooltip";
import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import { documentTypeLabel } from "@/lib/admin/documentLabels";
import { readPayoutBreakdown } from "@/lib/payout/breakdown";
import type { CancellationKind } from "@/lib/reservation/cancellationPolicy";
import { cn, formatINR, formatISTDate, formatISTDateTime, formatStatus } from "@/lib/utils";

function statusVariant(status: string) {
  if (["SUCCESS", "EMAIL_SENT", "STORED", "GENERATED"].includes(status)) return "success";
  if (["FAILED", "EMAIL_FAILED", "DELIVERY_BLOCKED"].includes(status)) return "destructive";
  return "warning";
}

function formatDateTimeRange(booking: AdminBookingRow) {
  return `${formatISTDate(booking.startDate)} | ${booking.startTime} - ${booking.endTime}`;
}

function gstModelLabel(value: AdminBookingDetail["gstModel"]) {
  if (value === "GST_STUDIO_AGENT") return "GST Studio";
  if (value === "NON_GST_PRINCIPAL") return "Non-GST";
  return "Unknown";
}

function gstModelVariant(value: AdminBookingDetail["gstModel"]) {
  if (value === "GST_STUDIO_AGENT") return "success";
  if (value === "NON_GST_PRINCIPAL") return "warning";
  return "secondary";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeAddons(value: unknown) {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      const name = typeof record.name === "string" ? record.name : "";
      if (!name) return null;
      return {
        name,
        qty: Number(record.qty || 1),
        price: Number(record.price || 0),
      };
    })
    .filter((item): item is { name: string; qty: number; price: number } => Boolean(item));
}

function PaymentCard({ payment }: { payment: AdminBookingPayment }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-foreground">{payment.label}</span>
        <span className="text-sm font-semibold text-foreground">{formatINR(payment.amount)}</span>
      </div>
      <div className="mt-1 wrap-break-word text-xs text-muted-foreground">
        {[formatISTDateTime(payment.createdAt), payment.paymentMethod, payment.cfTxnRef].filter(Boolean).join(" | ")}
      </div>
      <div className="mt-2 space-y-2">
        {payment.invoices.length > 0 ? payment.invoices.map((invoice) => (
          <div key={invoice.id} className="flex flex-wrap items-center gap-2">
            <Tooltip content={invoice.label}>
              <span className="font-mono text-xs">{invoice.invoiceNumber}</span>
            </Tooltip>
            <CompactPill label={formatStatus(invoice.status)} variant={statusVariant(invoice.status)} />
            {invoice.url ? (
              <div className="flex gap-2">
                <PdfActions href={invoice.url} label={invoice.label.toLowerCase()} size="sm" />
              </div>
            ) : null}
          </div>
        )) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            Customer invoice <CompactPill label="Pending" variant="warning" />
          </div>
        )}
      </div>
    </div>
  );
}

function BookingDetailSkeleton({ booking }: { booking: AdminBookingRow }) {
  const status = bookingStatus(booking);

  return (
    <div className="space-y-4" aria-label="Loading booking details">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="font-mono text-xs text-muted-foreground">{booking.bookingId}</div>
          <div className="mt-1 truncate text-lg font-semibold text-foreground">{booking.studioName}</div>
          <div className="mt-1 text-sm text-muted-foreground">{formatDateTimeRange(booking)}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <CompactPill label={status.label} variant={status.variant} />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, section) => (
          <SkeletonDetailSection key={section} fields={4} columns="sm:grid-cols-2" />
        ))}
      </div>

      <SkeletonDetailSection fields={3} columns="sm:grid-cols-3" />

      <SkeletonDetailSection>
        <Skeleton className="h-24 w-full rounded-lg" />
      </SkeletonDetailSection>

      <SkeletonDetailSection>
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-2.5 w-16 rounded" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          ))}
        </div>
      </SkeletonDetailSection>

      <SkeletonDetailSection>
        <Skeleton className="h-28 w-full rounded-lg" />
      </SkeletonDetailSection>
    </div>
  );
}

function SkeletonDetailSection({
  fields,
  columns,
  children,
}: {
  fields?: number;
  columns?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-background p-4 sm:p-5">
      <Skeleton className="h-4 w-40 rounded-md" />
      <div className="mt-3">
        {children ?? (
          <div className={cn("grid gap-3", columns)}>
            {Array.from({ length: fields ?? 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-2.5 w-24 rounded" />
                <Skeleton className="h-4 w-full rounded" />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

const CANCEL_LABELS: Record<CancellationKind, string> = {
  CUSTOMER: "Customer cancelled",
  STUDIO: "Studio cancelled",
  MISREPRESENTATION: "Misrepresented or inaccessible",
};

/** ContCave's cancellations and goodwill refunds for a V2 booking (plan section 4). */
function CancelOrRefund({ reservationId, detail, onChanged }: { reservationId: string; detail: AdminBookingDetail; onChanged: () => void }) {
  const [cancelKind, setCancelKind] = useState<CancellationKind | null>(null);
  const [isRefundOpen, setRefundOpen] = useState(false);
  const loadQuote = useCallback(
    () => getAdminCancellationQuoteAction({ reservationId, kind: cancelKind ?? "CUSTOMER" }),
    [reservationId, cancelKind],
  );
  if (detail.cancellationKinds.length === 0 && !detail.canRefund && !detail.recovery && !detail.refundAmount) return null;

  return (
    <DetailSection title="Cancellation and refunds">
      <div className="grid gap-3 sm:grid-cols-2">
        <DetailItem label="Refunded" value={detail.refundAmount ? formatINR(detail.refundAmount) : null} />
        <DetailItem
          label="Recovery from the studio"
          value={detail.recovery ? `${formatINR(detail.recovery.amount)} (${formatINR(detail.recovery.recoveredAmount)} recovered)` : null}
        />
      </div>
      {(detail.cancellationKinds.length > 0 || detail.canRefund) && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {detail.canRefund && <Button label="Issue refund" outline fit size="sm" onClick={() => setRefundOpen(true)} />}
          {detail.cancellationKinds.map((kind) => (
            <Button key={kind} label={CANCEL_LABELS[kind]} variant="destructive" outline fit size="sm" onClick={() => setCancelKind(kind)} />
          ))}
        </div>
      )}
      {cancelKind && (
        <CancelBookingModal
          nested
          loadQuote={loadQuote}
          confirm={(recovery) => adminCancelBookingAction({ reservationId, kind: cancelKind, ...recovery })}
          onClose={() => setCancelKind(null)}
          onCancelled={() => { setCancelKind(null); onChanged(); }}
        />
      )}
      {isRefundOpen && (
        <RefundBookingModal reservationId={reservationId} onClose={() => setRefundOpen(false)} onRefunded={() => { setRefundOpen(false); onChanged(); }} />
      )}
    </DetailSection>
  );
}

export default function BookingDetailModal({
  booking,
  detail,
  onClose,
  onChanged,
}: {
  booking: AdminBookingRow | null;
  detail: AdminBookingDetail | null;
  onClose: () => void;
  /** Staff who manage bookings can cancel or refund; the page reloads afterwards. */
  onChanged?: () => void;
}) {
  if (!booking) return null;

  if (!detail) {
    return (
      <Modal
        isOpen
        onCloseAction={onClose}
        title="Booking details"
        customWidth="max-w-5xl"
        customHeight="h-auto max-h-[92dvh]"
        body={<BookingDetailSkeleton booking={booking} />}
      />
    );
  }

  const addons = normalizeAddons(detail.selectedAddons);
  const pricingSnapshot = asRecord(detail.pricingSnapshot);
  const hasPricingSnapshot = Object.keys(pricingSnapshot).length > 0;
  const payoutBreakdown = readPayoutBreakdown(pricingSnapshot.payoutBreakdown);
  const status = bookingStatus(booking);

  return (
    <Modal
      isOpen={Boolean(booking)}
      onCloseAction={onClose}
      title="Booking details"
      customWidth="max-w-5xl"
      customHeight="h-auto max-h-[92dvh]"
      body={
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <div className="font-mono text-xs text-muted-foreground">{booking.bookingId}</div>
              <div className="mt-1 truncate text-lg font-semibold text-foreground">{booking.studioName}</div>
              <div className="mt-1 text-sm text-muted-foreground">{formatDateTimeRange(booking)}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <CompactPill label={status.label} variant={status.variant} />
              <CompactPill label={gstModelLabel(detail.gstModel)} variant={gstModelVariant(detail.gstModel)} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <DetailSection title="Parties & studio location">
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailItem label="Customer" value={booking.customerName} />
                <DetailItem label="Studio host / owner" value={booking.ownerName} />
                <DetailItem label="Studio name" value={booking.studioName} />
                <DetailItem
                  label="Studio location"
                  value={`${detail.listing.locationValue}${detail.listing.propertyStateCode ? ` (${detail.listing.propertyStateCode})` : ""}`}
                />
              </div>
            </DetailSection>

            <DetailSection title="Payment & invoicing">
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailItem label="Booking value" value={formatINR(booking.amount)} />
                <DetailItem label="Total collected" value={<span className="font-semibold text-foreground">{formatINR(detail.totalCollected)}</span>} />
              </div>
              <div className="mt-3 space-y-2">
                {detail.payments.length > 0 ? detail.payments.map((payment) => (
                  <PaymentCard key={payment.id} payment={payment} />
                )) : (
                  <div className="text-sm text-muted-foreground">No successful payments yet.</div>
                )}
              </div>
            </DetailSection>
          </div>

          <DetailSection title="Tax & GST information">
            <div className="grid gap-3 sm:grid-cols-3">
              <DetailItem
                label="GST model"
                value={
                  <div className="flex items-center gap-2">
                    <CompactPill label={gstModelLabel(detail.gstModel)} variant={gstModelVariant(detail.gstModel)} />
                    <span className="text-xs text-muted-foreground">
                      {detail.gstModel === "GST_STUDIO_AGENT" ? `Agent (${PLATFORM_COMMISSION_PERCENT}% commission)` : "Principal (Non-GST)"}
                    </span>
                  </div>
                }
              />
              <DetailItem label="Registered tax entity" value={detail.gstOwner || "ContCave Marketplace / Standard"} />
              <DetailItem label="Billing company" value={detail.billingCompany || <MutedDash title="No company provided" />} />
              <DetailItem label="Billing GSTIN" value={detail.billingGstin || <MutedDash title="No GSTIN provided" />} />
              <div className="sm:col-span-2">
                <DetailItem label="Billing address" value={detail.billingAddress || <MutedDash title="No billing address provided" />} />
              </div>
            </div>
          </DetailSection>

          <DetailSection title="Receipts & refund vouchers">
            {detail.vouchers.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Voucher #</th>
                      <th className="px-3 py-2">Document Type</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2 text-center">Status</th>
                      <th className="px-3 py-2">Issued</th>
                      <th className="px-3 py-2 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.vouchers.map((voucher) => (
                      <tr key={voucher.id} className="hover:bg-muted/20">
                        <td className="px-3 py-2 font-mono text-foreground">{voucher.voucherNumber}</td>
                        <td className="px-3 py-2">{documentTypeLabel(voucher.voucherType)}</td>
                        <td className="px-3 py-2 text-right font-medium text-foreground">{formatINR(voucher.amount)}</td>
                        <td className="px-3 py-2 text-center">
                          <CompactPill label={formatStatus(voucher.status)} variant={statusVariant(voucher.status)} />
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {voucher.issuedAt ? formatISTDateTime(voucher.issuedAt) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {voucher.voucherUrl ? (
                            <div className="flex justify-end gap-2">
                              <PdfActions href={voucher.voucherUrl} label="voucher" size="sm" />
                            </div>
                          ) : (
                            <MutedDash />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-2 text-sm text-muted-foreground">No receipt vouchers or refunds issued for this booking.</div>
            )}
          </DetailSection>

          {onChanged ? <CancelOrRefund reservationId={booking.id} detail={detail} onChanged={onChanged} /> : null}

          {payoutBreakdown ? (
            <DetailSection title="Payout breakdown">
              <PayoutBreakdownTable breakdown={payoutBreakdown} v2={detail.v2} />
            </DetailSection>
          ) : null}

          <DetailSection title="Booking composition">
            <div className="grid gap-4 lg:grid-cols-3">
              <div>
                <DetailLabel>Package</DetailLabel>
                {detail.selectedPackage ? (
                  <div className="mt-2 rounded-lg border border-border p-3">
                    <div className="font-medium text-foreground">{detail.selectedPackage.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {detail.selectedPackage.durationHours}h | {formatINR(detail.selectedPackage.offeredPrice)}
                    </div>
                    {detail.selectedPackage.description ? (
                      <p className="mt-2 text-sm text-muted-foreground">{detail.selectedPackage.description}</p>
                    ) : null}
                    {detail.selectedPackage.features.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {detail.selectedPackage.features.map((feature) => (
                          <CompactPill key={feature} label={feature} variant="secondary" />
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-2 text-sm text-muted-foreground">No package selected</div>
                )}
              </div>

              <div>
                <DetailLabel>Sets</DetailLabel>
                {detail.selectedSets.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {detail.selectedSets.map((set) => (
                      <div key={set.id} className="rounded-lg border border-border p-3">
                        <div className="font-medium text-foreground">{set.name}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{formatINR(set.price)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 text-sm text-muted-foreground">
                    {detail.listing.hasSets ? "No set information stored" : "Full studio booking"}
                  </div>
                )}
              </div>

              <div>
                <DetailLabel>Add-ons</DetailLabel>
                {addons.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {addons.map((addon) => (
                      <div key={`${addon.name}-${addon.qty}`} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                        <span className="min-w-0 wrap-break-word text-sm font-medium">{addon.name}</span>
                        <span className="shrink-0 text-sm text-muted-foreground">{addon.qty} x {formatINR(addon.price)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 text-sm text-muted-foreground">No add-ons selected</div>
                )}
              </div>
            </div>
          </DetailSection>

          <div className="grid gap-4">
            <DetailSection title="Operational notes & pricing snapshot">
              <div className="grid gap-3">
                {detail.rejectReason ? <DetailItem label="Reject reason" value={detail.rejectReason} /> : null}
                {hasPricingSnapshot ? (
                  <div>
                    <DetailLabel>Pricing snapshot</DetailLabel>
                    <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-muted p-3 text-xs text-foreground">
                      {JSON.stringify(pricingSnapshot, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">No additional operational notes.</div>
                )}
              </div>
            </DetailSection>
          </div>
        </div>
      }
    />
  );
}
