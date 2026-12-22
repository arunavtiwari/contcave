"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { FiAlertCircle, FiCalendar, FiDownload, FiFileText, FiPlus, FiRepeat, FiSend, FiTrendingUp } from "react-icons/fi";
import { toast } from "sonner";

import {
  type AdminDocumentRow,
  type AdminPayoutRow,
  approveDamageClaimAction,
  type getAdminBookingOperations,
  markPayoutPaidManuallyAction,
  rejectDamageClaimAction,
  retryAdminInvoiceEmailAction,
  retryAdminVoucherEmailAction,
  retryDocumentGenerationAction,
} from "@/app/actions/adminBookingActions";
import AdminFilterBar from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import AdminTabs from "@/components/admin/AdminTabs";
import AuditTable from "@/components/admin/bookings/AuditTable";
import BookingDetailModal from "@/components/admin/bookings/BookingDetailModal";
import BookingsTable from "@/components/admin/bookings/BookingsTable";
import DamageClaimsTable, { type DamageClaimDecision } from "@/components/admin/bookings/DamageClaimsTable";
import DocumentsTable from "@/components/admin/bookings/DocumentsTable";
import { toExportRows } from "@/components/admin/bookings/exportRows";
import PayoutsTable from "@/components/admin/bookings/PayoutsTable";
import { useBookingDetail } from "@/components/admin/bookings/useBookingDetail";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import { TablePagination } from "@/components/ui/Table";
import Textarea from "@/components/ui/Textarea";
import { type AdminBookingTab, bookingTabsFor } from "@/lib/admin/bookingTabs";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { downloadCsv } from "@/lib/csv";
import { can } from "@/lib/user/permissions";
import { formatINR } from "@/lib/utils";
import type { UserRole } from "@/types/user";

const CreateOfflineBookingModal = dynamic(
  () => import("@/components/admin/CreateOfflineBookingModal"),
  { ssr: false }
);

const BOOKINGS_PATH = "/admin/dashboard/bookings";

const DOCUMENT_EMPTY_LABELS: Partial<Record<AdminBookingTab, string>> = {
  ownerInvoices: "No owner invoices yet.",
  vouchers: "No receipts or refunds yet.",
  failures: "No failed documents.",
};

type Props = Awaited<ReturnType<typeof getAdminBookingOperations>> & { role: UserRole };

const bookingsHref = (tab: AdminBookingTab, page: number, pageSize: number) =>
  `${BOOKINGS_PATH}?${new URLSearchParams({ tab, page: String(page), pageSize: String(pageSize) }).toString()}`;

export default function AdminBookingsClient({
  activeTab,
  operationPage,
  operationPageSize,
  operationTotal,
  tabCounts,
  customerInvoiceTotal,
  pendingCustomerInvoiceTotal,
  bookings,
  documents,
  payouts,
  audits,
  damageClaims,
  role,
}: Props) {
  const router = useRouter();
  const canManage = can(role, "bookings.manage");
  const tabs = bookingTabsFor(role);
  const allows = (key: AdminBookingTab) => tabs.some((item) => item.key === key);
  const [tab, setOptimisticTab] = useOptimistic(activeTab);
  const [isNavigating, startNavigation] = useTransition();
  const [pendingDocumentId, setPendingDocumentId] = useState<string | null>(null);
  const [manualPayout, setManualPayout] = useState<AdminPayoutRow | null>(null);
  const [manualPayoutReference, setManualPayoutReference] = useState("");
  const [isCreateOfflineBookingModalOpen, setIsCreateOfflineBookingModalOpen] = useState(false);
  const [claimDecision, setClaimDecision] = useState<DamageClaimDecision | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isPending, startTransition] = useTransition();
  const { selectedBooking, bookingDetail, openBookingDetail, closeBookingDetail } = useBookingDetail();

  const navigate = (nextTab: AdminBookingTab, page: number, pageSize: number) =>
    startNavigation(() => {
      setOptimisticTab(nextTab);
      router.push(bookingsHref(nextTab, page, pageSize), { scroll: false });
    });

  const activeRows: Array<Record<string, unknown>> =
    tab === "bookings" ? bookings : tab === "payouts" ? payouts : tab === "audit" ? audits : tab === "damageClaims" ? damageClaims : documents;

  const retryDocument = (document: AdminDocumentRow) => {
    setPendingDocumentId(document.id);
    startTransition(async () => {
      const generate = document.problem === "generation";
      const res = generate
        ? await retryDocumentGenerationAction({ kind: document.kind === "refundPending" ? "refund" : document.kind, id: document.id })
        : document.kind === "invoice"
          ? await retryAdminInvoiceEmailAction({ invoiceId: document.id })
          : await retryAdminVoucherEmailAction({ voucherId: document.id });
      setPendingDocumentId(null);
      if (!res.success) {
        toast.error(res.error || (generate ? "The document couldn't be generated" : "Email retry failed"));
        return;
      }
      toast.success(document.kind === "refundRefused" ? "Refund sent again" : generate ? "Document generated" : "Email retry queued");
      router.refresh();
    });
  };

  const confirmManualPayout = () => {
    if (!manualPayout) return;
    const payout = manualPayout;
    startTransition(async () => {
      const res = await markPayoutPaidManuallyAction({
        transactionId: payout.id,
        reference: manualPayoutReference.trim() || undefined,
      });
      if (!res.success || !res.data) {
        toast.error(res.error || "Couldn't mark the payout as paid");
        return;
      }
      setManualPayout(null);
      setManualPayoutReference("");
      toast.success("Payout marked as paid. It won't be paid out automatically.");
      router.refresh();
    });
  };

  const confirmClaimDecision = () => {
    if (!claimDecision) return;
    const { claim, decision } = claimDecision;
    startTransition(async () => {
      const res = decision === "approve"
        ? await approveDamageClaimAction({ chargeId: claim.id })
        : await rejectDamageClaimAction({ chargeId: claim.id, reason: rejectReason });
      if (!res.success) {
        toast.error(res.error || "Couldn't update the damage claim");
        return;
      }
      setClaimDecision(null);
      setRejectReason("");
      toast.success(decision === "approve" ? "Claim approved. The customer has the payment link." : "Claim rejected. The studio has been told why.");
      router.refresh();
    });
  };

  const isLoading = isNavigating || tab !== activeTab;
  const paginationFooter = (
    <TablePagination
      page={operationPage}
      pageSize={operationPageSize}
      total={operationTotal}
      pageSizeOptions={[...ADMIN_PAGE_SIZES]}
      label={tab === "bookings" ? "bookings" : tab === "payouts" ? "payouts" : tab === "damageClaims" ? "claims" : "records"}
      hrefForPage={(page, size) => bookingsHref(tab, page, size || operationPageSize)}
      onPageSizeChange={(size) => navigate(tab, 1, size)}
      onPageChange={(page) => navigate(tab, page, operationPageSize)}
    />
  );
  const documentEmptyLabel = DOCUMENT_EMPTY_LABELS[tab];

  return (
    <AdminPage
      stats={(
        <StatGrid columns={6}>
          <StatCard icon={FiCalendar} tone="info" label="Bookings" value={tabCounts.bookings ?? 0} />
          <StatCard icon={FiFileText} tone="success" label="Customer invoices" value={customerInvoiceTotal} />
          <StatCard icon={FiAlertCircle} tone="warning" label="Pending invoices" value={pendingCustomerInvoiceTotal} />
          {allows("ownerInvoices") && <StatCard icon={FiTrendingUp} tone="neutral" label="Owner invoices" value={tabCounts.ownerInvoices ?? 0} />}
          {allows("vouchers") && <StatCard icon={FiRepeat} tone="neutral" label="Receipts & refunds" value={tabCounts.vouchers ?? 0} />}
          {allows("payouts") && <StatCard icon={FiSend} tone="success" label="Payouts" value={tabCounts.payouts ?? 0} />}
        </StatGrid>
      )}
      toolbar={(
        <AdminFilterBar
          tabs={(
            <AdminTabs
              activeId={tab}
              ariaLabel="Booking operations views"
              onSelect={(nextTab) => navigate(nextTab as AdminBookingTab, 1, operationPageSize)}
              items={tabs.map((item) => ({
                id: item.key,
                label: item.label,
                count: tabCounts[item.key],
                href: bookingsHref(item.key, 1, operationPageSize),
              }))}
            />
          )}
        >
          <Button
            label="Export CSV"
            icon={FiDownload}
            fit
            size="sm"
            outline
            onClick={() => downloadCsv(`contcave-${tab}.csv`, toExportRows(activeRows))}
            disabled={activeRows.length === 0 || isLoading}
          />
          {canManage && (
            <Button
              label="Create booking"
              icon={FiPlus}
              fit
              size="sm"
              onClick={() => setIsCreateOfflineBookingModalOpen(true)}
            />
          )}
        </AdminFilterBar>
      )}
    >
      {tab === "bookings" && (
        <BookingsTable
          rows={bookings}
          footer={paginationFooter}
          isLoading={isLoading}
          pageSize={operationPageSize}
          onOpenDetail={openBookingDetail}
        />
      )}

      {documentEmptyLabel && (
        <DocumentsTable
          rows={documents}
          footer={paginationFooter}
          isLoading={isLoading}
          pageSize={operationPageSize}
          emptyLabel={documentEmptyLabel}
          canManage={canManage}
          pendingId={isPending ? pendingDocumentId : null}
          onRetry={retryDocument}
        />
      )}

      {tab === "payouts" && (
        <PayoutsTable
          rows={payouts}
          footer={paginationFooter}
          isLoading={isLoading}
          pageSize={operationPageSize}
          canManage={canManage}
          onMarkPaid={(payout) => { setManualPayout(payout); setManualPayoutReference(""); }}
        />
      )}

      {tab === "damageClaims" && (
        <DamageClaimsTable
          rows={damageClaims}
          footer={paginationFooter}
          isLoading={isLoading}
          pageSize={operationPageSize}
          pendingId={isPending ? claimDecision?.claim.id ?? null : null}
          onDecide={(decision) => { setClaimDecision(decision); setRejectReason(""); }}
        />
      )}

      {tab === "audit" && (
        <AuditTable
          rows={audits}
          footer={paginationFooter}
          isLoading={isLoading}
          pageSize={operationPageSize}
        />
      )}

      <Modal
        isOpen={Boolean(manualPayout)}
        onCloseAction={() => !isPending && setManualPayout(null)}
        onSubmitAction={confirmManualPayout}
        title="Mark payout as paid"
        actionLabel={isPending ? "Saving..." : "Mark as paid"}
        secondaryActionLabel="Cancel"
        secondaryActionAction={() => setManualPayout(null)}
        disabled={isPending}
        body={
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-muted-foreground">
              Use this after you&apos;ve paid the studio yourself, for example with a manual Cashfree transfer.
              {" "}<span className="font-medium text-foreground">{formatINR(manualPayout?.payoutAmount || 0)}</span> for booking{" "}
              <span className="font-mono text-foreground">{manualPayout?.bookingId || manualPayout?.id}</span> ({manualPayout?.studioName}) will be
              recorded as paid and never paid out automatically.
            </p>
            <Input
              id="manual-payout-reference"
              label="Transfer reference (optional)"
              placeholder="Cashfree transfer ID or UTR"
              maxLength={120}
              value={manualPayoutReference}
              onChange={(event) => setManualPayoutReference(event.target.value)}
            />
          </div>
        }
      />

      <Modal
        isOpen={Boolean(claimDecision)}
        onCloseAction={() => !isPending && setClaimDecision(null)}
        onSubmitAction={confirmClaimDecision}
        title={claimDecision?.decision === "reject" ? "Reject damage claim" : "Approve damage claim"}
        actionLabel={isPending ? "Saving..." : claimDecision?.decision === "reject" ? "Reject claim" : "Approve and send link"}
        primaryActionVariant={claimDecision?.decision === "reject" ? "destructive" : "default"}
        secondaryActionLabel="Cancel"
        secondaryActionAction={() => setClaimDecision(null)}
        disabled={isPending}
        actionDisabled={claimDecision?.decision === "reject" && rejectReason.trim().length < 5}
        body={
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">{formatINR(claimDecision?.claim.amount || 0)}</span> for booking{" "}
              <span className="font-mono text-foreground">{claimDecision?.claim.bookingId}</span> ({claimDecision?.claim.studioName}).{" "}
              {claimDecision?.decision === "reject"
                ? "The studio is emailed the reason and the customer is never asked to pay."
                : "Check that the bill or quote shows the actual cost of the loss. The customer is then sent the payment link."}
            </p>
            {claimDecision?.decision === "reject" ? (
              <Textarea
                id="damage-claim-reject-reason"
                label="Reason"
                placeholder="For example, the quote does not match the damage described"
                rows={3}
                maxLength={500}
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
              />
            ) : (
              <Button href={claimDecision?.claim.proofUrl} target="_blank" variant="link" size="sm" label="View bill or quote" fit />
            )}
          </div>
        }
      />

      <BookingDetailModal
        booking={selectedBooking}
        detail={bookingDetail}
        onClose={closeBookingDetail}
        onChanged={canManage ? () => { closeBookingDetail(); router.refresh(); } : undefined}
      />

      {canManage && (
        <CreateOfflineBookingModal
          isOpen={isCreateOfflineBookingModalOpen}
          onClose={() => setIsCreateOfflineBookingModalOpen(false)}
        />
      )}
    </AdminPage>
  );
}
