"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { BsFileEarmarkText } from "react-icons/bs";
import { FiX } from "react-icons/fi";
import { toast } from "sonner";

import { loadHostReservationsPageAction } from "@/app/actions/dashboardListActions";
import {
  cancelAdditionalChargeAction,
  cancelBookingAction,
  cancelExtensionRequestAction,
  checkInReservationAction,
  completeReservationAction,
  createAdditionalChargeAction,
  createExtensionRequestAction,
  deleteReservationAction,
  getCancellationQuoteAction,
  getExtensionAvailabilityAction,
  markNoShowReservationAction,
  updateAdditionalChargeAction,
  updateReservationAction,
} from "@/app/actions/reservationActions";
import ImageUpload from "@/components/inputs/ImageUpload";
import ListingCard from "@/components/listing/ListingCard";
import CancelBookingModal from "@/components/modals/CancelBookingModal";
import Modal from "@/components/modals/Modal";
import ReservationDetailModal from "@/components/modals/ReservationDetailModal";
import Button from "@/components/ui/Button";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import Input from "@/components/ui/Input";
import Select, { type SelectOption } from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { useOpenChat } from "@/hooks/useOpenChat";
import { useReservationDetail } from "@/hooks/useReservationDetail";
import { type ListPage, pageLoader } from "@/lib/infiniteList";
import { isV2 } from "@/lib/invoice/flow";
import { DAMAGE_PROOF_MAX_BYTES, DAMAGE_PROOF_TYPES, damageClaimStatusLabel, damageProofFolder } from "@/lib/post-booking/damageClaim";
import { extraHourRate } from "@/lib/pricing";
import { uploadToR2 } from "@/lib/storage/upload";
import { formatINR } from "@/lib/utils";
import { SafeReservation } from "@/types/reservation";
import { SafeUser } from "@/types/user";

const NOTICE = "rounded-lg max-md:rounded-2xl border p-3 max-md:p-4 text-sm";
const NOTICE_WARNING = `${NOTICE} border-warning/30 bg-warning/10`;
const NOTICE_DANGER = `${NOTICE} border-destructive/30 bg-destructive/10`;

const extensionPriceFor = (hourlyRate: number, minutes: number) => Math.max(1, Math.ceil((hourlyRate * minutes) / 60));

const rejectReasonOptions: SelectOption[] = [
  { value: "Studio unavailable for the selected date/time", label: "Studio unavailable for the selected date/time" },
  { value: "Technical / maintenance issue", label: "Technical / maintenance issue" },
  { value: "Booking details incomplete or unclear", label: "Booking details incomplete or unclear" },
  { value: "Customer requested cancellation", label: "Customer requested cancellation" },
  { value: "Other (please specify)", label: "Other (please specify)" },
];

type Props = { firstPage: ListPage<SafeReservation>; currentUser?: SafeUser | null; linkedReservation: SafeReservation | null };

const loadReservationsPage = pageLoader(loadHostReservationsPageAction);
type ListingAddonItem = { id: string; name: string; price: number; qty: number };

function getListingAddonItems(reservation: SafeReservation | null): ListingAddonItem[] {
  const rawAddons = reservation?.listing?.addons;
  if (!Array.isArray(rawAddons)) return [];
  return rawAddons.map((addon, index) => {
    if (!addon || typeof addon !== "object" || Array.isArray(addon)) return null;
    const item = addon as unknown as Record<string, unknown>;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const price = Math.round(Number(item.price || 0));
    const qty = Math.max(1, Math.round(Number(item.qty || 1)));
    if (!name || price < 0) return null;
    return { id: typeof item.id === "string" && item.id ? item.id : `${name}-${index}`, name, price, qty };
  }).filter((addon): addon is ListingAddonItem => Boolean(addon));
}

function ReservationsClient({ firstPage, currentUser, linkedReservation }: Props) {
  const router = useRouter();
  const hostReservations = useInfiniteList({ initial: firstPage, loadPage: loadReservationsPage, followInitial: true });
  const reservations = hostReservations.list.items;
  const [deletingId, setDeletingId] = useState("");
  const [isModalOpen, setModalOpen] = useState(false);
  const [modalAction, setModalAction] = useState<"delete" | "reject" | "">("");
  const [selectedId, setSelectedId] = useState("");
  const bookingDetail = useReservationDetail(linkedReservation);
  const closeBookingDetail = bookingDetail.close;
  const [rejectReasonOption, setRejectReasonOption] = useState("");
  const [rejectReasonText, setRejectReasonText] = useState("");
  const [extensionReservation, setExtensionReservation] = useState<SafeReservation | null>(null);
  const [extensionDuration, setExtensionDuration] = useState(30);
  const [extensionAmount, setExtensionAmount] = useState(0);
  const [extensionAvailability, setExtensionAvailability] = useState<{ maxDurationMinutes: number; maxEndTime: string; reason?: string | null } | null>(null);
  const [chargeReservation, setChargeReservation] = useState<SafeReservation | null>(null);
  const [editingChargeId, setEditingChargeId] = useState<string | null>(null);
  const [chargeType, setChargeType] = useState<"SERVICE" | "DAMAGE">("SERVICE");
  const [chargeName, setChargeName] = useState("");
  const [chargeQty, setChargeQty] = useState(1);
  const [chargeUnitPrice, setChargeUnitPrice] = useState(0);
  const [chargeNote, setChargeNote] = useState("");
  const [chargeProof, setChargeProof] = useState<File | null>(null);
  const [cancellingId, setCancellingId] = useState("");
  const loadCancellationQuote = useCallback(() => getCancellationQuoteAction({ reservationId: cancellingId, kind: "STUDIO" }), [cancellingId]);

  const resetModal = useCallback(() => {
    setModalOpen(false); setModalAction(""); setRejectReasonOption(""); setRejectReasonText("");
    setSelectedId(""); closeBookingDetail();
  }, [closeBookingDetail]);
  const handleDeleteModal = useCallback((id: string) => { setSelectedId(id); setModalAction("delete"); setModalOpen(true); }, []);
  const handleRejectModal = useCallback((id: string) => { setSelectedId(id); setRejectReasonOption(""); setRejectReasonText(""); setModalAction("reject"); setModalOpen(true); }, []);

  const onApprove = useCallback(async (id: string) => {
    setDeletingId(id);
    try {
      const res = await updateReservationAction({ reservationId: id, status: "CONFIRMED" });
      if (res.success) { toast.success("Reservation approved", { id: "Reservation_Approved" }); router.refresh(); }
      else toast.error(res.error || "Something went wrong approving the reservation.", { id: "Reservation_Error_3" });
    } catch { toast.error("Something went wrong", { id: "Reservation_Error_3" }); }
    finally { setDeletingId(""); }
  }, [router]);
  const onReject = useCallback((id: string) => handleRejectModal(id), [handleRejectModal]);
  const onChat = useOpenChat();

  const runReservationAction = useCallback(async (id: string, action: (input: { reservationId: string }) => Promise<{ success?: boolean; error?: string }>, successMessage: string) => {
    setDeletingId(id);
    try {
      const res = await action({ reservationId: id });
      if (res.success) { toast.success(successMessage); router.refresh(); }
      else toast.error(res.error || "Something went wrong");
    } catch { toast.error("Something went wrong");
    } finally { setDeletingId(""); }
  }, [router]);

  const handleExtend = useCallback((reservation: SafeReservation) => {
    const hourlyRate = reservation.listing ? extraHourRate(reservation.listing) : 0;
    setExtensionReservation(reservation); setExtensionDuration(30);
    setExtensionAmount(extensionPriceFor(hourlyRate, 30)); setExtensionAvailability(null);
    getExtensionAvailabilityAction({ reservationId: reservation.id }).then((res) => {
      if (res.success && res.data) {
        setExtensionAvailability(res.data);
        if (res.data.maxDurationMinutes > 0) {
          const minutes = Math.min(30, res.data.maxDurationMinutes);
          setExtensionDuration(minutes);
          setExtensionAmount(extensionPriceFor(hourlyRate, minutes));
        }
      } else toast.error(res.error || "Unable to check extension availability");
    }).catch(() => toast.error("Unable to check extension availability"));
  }, []);

  const handleAddCharge = useCallback((reservation: SafeReservation, type: "SERVICE" | "DAMAGE") => {
    setChargeReservation(reservation); setEditingChargeId(null); setChargeType(type);
    setChargeName(type === "DAMAGE" ? "Damage charge" : ""); setChargeQty(1); setChargeUnitPrice(0); setChargeNote(""); setChargeProof(null);
  }, []);
  const handleEditCharge = useCallback((reservation: SafeReservation, chargeId: string) => {
    const charge = reservation.pendingCharges?.find((item) => item.id === chargeId);
    const firstItem = Array.isArray(charge?.items) ? charge.items[0] as { name?: string; qty?: number; unitPrice?: number } : null;
    setChargeReservation(reservation); setEditingChargeId(chargeId); setChargeType(charge?.type || "SERVICE");
    setChargeName(firstItem?.name || ""); setChargeQty(Number(firstItem?.qty || 1));
    setChargeUnitPrice(Number(firstItem?.unitPrice || charge?.totalAmount || 0)); setChargeNote(charge?.note || "");
  }, []);

  const submitExtension = useCallback(async () => {
    if (!extensionReservation) return;
    if (extensionAvailability && extensionAvailability.maxDurationMinutes <= 0) return toast.error("No extension slot is available");
    if (extensionAvailability && extensionDuration > extensionAvailability.maxDurationMinutes) return toast.error("Extension duration exceeds the available slot");
    setDeletingId(extensionReservation.id);
    try {
      const res = await createExtensionRequestAction({ reservationId: extensionReservation.id, durationMinutes: extensionDuration, extraAmount: extensionAmount });
      if (res.success) { toast.success("Extension payment link created"); setExtensionReservation(null); router.refresh(); }
      else toast.error(res.error || "Unable to create extension");
    } catch { toast.error("Unable to create extension");
    } finally { setDeletingId(""); }
  }, [extensionAmount, extensionAvailability, extensionDuration, extensionReservation, router]);

  const submitCharge = useCallback(async () => {
    if (!chargeReservation) return;
    setDeletingId(chargeReservation.id);
    try {
      const payload = { items: [{ name: chargeName, qty: chargeQty, unitPrice: chargeUnitPrice }], note: chargeNote };
      const [proofDocumentRef] = chargeProof ? await uploadToR2([chargeProof], damageProofFolder(chargeReservation.id), { access: "private" }) : [];
      const res = editingChargeId
        ? await updateAdditionalChargeAction({ additionalChargeId: editingChargeId, ...payload })
        : await createAdditionalChargeAction({ reservationId: chargeReservation.id, type: chargeType, ...payload, proofDocumentRef });
      if (res.success) { toast.success(editingChargeId ? "Charge updated" : proofDocumentRef ? "Damage claim sent for approval" : "Charge payment link created"); setChargeReservation(null); setEditingChargeId(null); router.refresh(); }
      else toast.error(res.error || "Unable to create charge");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to upload the bill or quote"); }
    finally { setDeletingId(""); }
  }, [chargeName, chargeNote, chargeProof, chargeQty, chargeReservation, chargeType, chargeUnitPrice, editingChargeId, router]);

  const cancelPendingExtension = useCallback(async (extensionRequestId: string) => {
    const res = await cancelExtensionRequestAction({ extensionRequestId }).catch(() => null);
    if (res?.success) { toast.success("Extension request cancelled"); router.refresh(); } else toast.error(res?.error || "Unable to cancel extension");
  }, [router]);
  const cancelPendingCharge = useCallback(async (additionalChargeId: string) => {
    const res = await cancelAdditionalChargeAction({ additionalChargeId }).catch(() => null);
    if (res?.success) { toast.success("Charge cancelled"); router.refresh(); } else toast.error(res?.error || "Unable to cancel charge");
  }, [router]);

  const handleConfirmAction = useCallback(() => {
    if (!selectedId) return toast.error("No reservation selected.");
    if (modalAction === "delete") {
      setDeletingId(selectedId);
      deleteReservationAction({ reservationId: selectedId }).then((res) => {
        if (res.success) { toast.info("Reservation deleted", { id: "Reservation_Deleted" }); router.refresh(); }
        else toast.error(res.error || "Something went wrong", { id: "Reservation_Error_2" });
      }).catch(() => { toast.error("Something went wrong", { id: "Reservation_Error_2" }); }).finally(() => { setDeletingId(""); resetModal(); });
    } else if (modalAction === "reject") {
      const isOther = rejectReasonOption === "Other (please specify)";
      const finalReason = isOther ? rejectReasonText.trim() : rejectReasonOption.trim();
      if (!finalReason) return toast.error("Please select or enter a rejection reason");
      if (isOther && finalReason.length < 10) return toast.error("Please enter at least 10 characters for the reason");
      setDeletingId(selectedId);
      updateReservationAction({ reservationId: selectedId, status: "CANCELLED", rejectReason: finalReason }).then((res) => {
        if (res.success) { toast.info("Reservation rejected", { id: "Reservation_Rejected" }); router.refresh(); }
        else toast.error(res.error || "Something went wrong", { id: "Reservation_Error_4" });
      }).catch(() => { toast.error("Something went wrong", { id: "Reservation_Error_2" }); }).finally(() => { setDeletingId(""); resetModal(); });
    }
  }, [modalAction, selectedId, rejectReasonOption, rejectReasonText, router, resetModal]);

  const listingAddonItems = chargeType === "SERVICE" ? getListingAddonItems(chargeReservation) : [];
  const needsDamageProof = chargeType === "DAMAGE" && !editingChargeId && isV2(chargeReservation);

  return <>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8 max-md:gap-6">
      {reservations.map((reservation) => <div key={reservation.id} className="space-y-3">
        {(reservation.pendingExtensions || []).map((extension) => <div key={extension.id} className={NOTICE_WARNING}>
          <div className="font-medium text-foreground">Extension pending payment: {formatINR(extension.extraAmount)}, until {extension.requestedEndTime}</div>
          <Button variant="link" size="sm" className="mt-2 text-xs font-semibold" onClick={() => cancelPendingExtension(extension.id)} label="Cancel request" />
        </div>)}
        {(reservation.damageClaims || []).map((claim) => <div key={claim.id} className={claim.status === "REJECTED" ? NOTICE_DANGER : NOTICE_WARNING}>
          <div className="font-medium text-foreground">Damage claim: {formatINR(claim.totalAmount)}</div>
          <div className="mt-1 text-muted-foreground">{damageClaimStatusLabel(claim)}</div>
          {claim.status === "AWAITING_APPROVAL" && <Button variant="link" size="sm" className="mt-2 text-xs font-semibold" onClick={() => cancelPendingCharge(claim.id)} label="Withdraw claim" />}
        </div>)}
        {(reservation.pendingCharges || []).map((charge) => <div key={charge.id} className={NOTICE_WARNING}>
          <div className="font-medium text-foreground">Pending {charge.type === "DAMAGE" ? "damage" : "service"} charge: {formatINR(charge.totalAmount)}</div>
          <div className="mt-2 flex gap-3 text-xs font-semibold"><Button variant="link" size="sm" className="text-xs font-semibold" onClick={() => handleEditCharge(reservation, charge.id)} label="Edit" /><Button variant="link" size="sm" className="text-xs font-semibold" onClick={() => cancelPendingCharge(charge.id)} label="Cancel" /></div>
        </div>)}
        <ListingCard data={reservation.listing} reservation={reservation} actionId={reservation.id} onDelete={handleDeleteModal} onApprove={onApprove} onReject={onReject} onCheckIn={(id) => runReservationAction(id, checkInReservationAction, "Reservation checked in")} onComplete={(id) => runReservationAction(id, completeReservationAction, "Reservation completed")} onNoShow={(id) => runReservationAction(id, markNoShowReservationAction, "Reservation marked no-show")} onExtend={handleExtend} onAddCharge={handleAddCharge} onCancelBooking={(reservation) => setCancellingId(reservation.id)} onChat={onChat} onShowInfo={bookingDetail.show} disabled={deletingId === reservation.id} currentUser={currentUser} allowScale={false} isHost />
      </div>)}
    </div>
    <InfiniteListFooter sentinelRef={hostReservations.sentinelRef} status={hostReservations.status} onRetry={hostReservations.retry} noun="reservations" />

    {cancellingId && <CancelBookingModal loadQuote={loadCancellationQuote} confirm={() => cancelBookingAction({ reservationId: cancellingId, kind: "STUDIO" })} onClose={() => setCancellingId("")} onCancelled={() => { setCancellingId(""); router.refresh(); }} />}

    <ReservationDetailModal isOpen={bookingDetail.isOpen} onCloseAction={bookingDetail.close} reservation={bookingDetail.reservation} showClient />

    {isModalOpen && <Modal isOpen={isModalOpen} onCloseAction={() => !deletingId && setModalOpen(false)} onSubmitAction={handleConfirmAction} title={modalAction === "reject" ? "Reason for Rejecting This Booking" : "Delete Reservation"} body={modalAction === "reject" ? <div className="space-y-4"><p>Please select or specify a reason. This will be shared with the customer.</p><Select aria-label="Rejection reason" options={rejectReasonOptions} value={rejectReasonOption} onChange={setRejectReasonOption} disabled={!!deletingId} placeholder="Select a reason" />{rejectReasonOption === "Other (please specify)" && <Textarea id="reject-reason-text" aria-label="Rejection reason" rows={4} placeholder="Enter a short reason (min. 10 characters)" value={rejectReasonText} onChange={(event) => setRejectReasonText(event.target.value)} disabled={!!deletingId} />}</div> : <p className="text-center">Are you sure you want to delete this reservation?</p>} actionLabel={modalAction === "reject" ? "Reject Booking" : "Delete Reservation"} />}

    {extensionReservation && <Modal isOpen onCloseAction={() => !deletingId && setExtensionReservation(null)} onSubmitAction={submitExtension} title="Extend session" body={<div className="space-y-4">
      {extensionAvailability && <p className="text-sm text-muted-foreground">{extensionAvailability.maxDurationMinutes > 0 ? `Available until ${extensionAvailability.maxEndTime} (${extensionAvailability.maxDurationMinutes} minutes)` : extensionAvailability.reason || "No extension slot is available"}</p>}
      <Input id="extension-duration" placeholder="e.g. 30" label="Duration (minutes)" type="number" min={1} max={extensionAvailability?.maxDurationMinutes || undefined} value={extensionDuration} onChange={(event) => {
        const minutes = Number(event.target.value);
        setExtensionDuration(minutes);
        if (extensionReservation?.listing) setExtensionAmount(extensionPriceFor(extraHourRate(extensionReservation.listing), minutes));
      }} disabled={!!deletingId} />
      <Input id="extension-amount" placeholder="e.g. 500" label="Amount" type="number" min={1} value={extensionAmount} onChange={(event) => setExtensionAmount(Number(event.target.value))} disabled={!!deletingId} />
    </div>} actionLabel="Send Payment Link" actionDisabled={Boolean(extensionAvailability && (extensionAvailability.maxDurationMinutes <= 0 || extensionDuration > extensionAvailability.maxDurationMinutes)) || extensionDuration < 1 || extensionAmount < 1} />}

    {chargeReservation && <Modal isOpen onCloseAction={() => { if (!deletingId) { setChargeReservation(null); setEditingChargeId(null); } }} onSubmitAction={submitCharge} title={editingChargeId ? "Edit Charge" : chargeType === "DAMAGE" ? "Damage Charge" : "Add Services"} body={<div className="space-y-4">
      {listingAddonItems.length > 0 && <div><div className="mb-2 text-sm font-medium">Listing services</div><div className="flex flex-wrap gap-2">{listingAddonItems.map((addon) => <Button key={addon.id} variant="outline" fit className="h-auto flex-col items-start gap-0 rounded-md px-3 py-2 text-left font-normal" onClick={() => { setChargeName(addon.name); setChargeQty(addon.qty); setChargeUnitPrice(addon.price); }} disabled={!!deletingId}><span className="block font-medium">{addon.name}</span><span className="block text-xs text-muted-foreground">{formatINR(addon.price)}</span></Button>)}</div></div>}
      <Input id="charge-name" placeholder="e.g. Extra light stand" label="Item name" value={chargeName} onChange={(event) => setChargeName(event.target.value)} disabled={!!deletingId} />
      <div className="grid grid-cols-2 gap-3"><Input id="charge-qty" placeholder="1" label="Qty" type="number" min={1} value={chargeQty} onChange={(event) => setChargeQty(Number(event.target.value))} disabled={!!deletingId} /><Input id="charge-unit-price" placeholder="e.g. 500" label="Unit price" type="number" min={1} value={chargeUnitPrice} onChange={(event) => setChargeUnitPrice(Number(event.target.value))} disabled={!!deletingId} /></div>
      <Textarea id="charge-note" placeholder="What the charge is for" label="Note" rows={3} value={chargeNote} onChange={(event) => setChargeNote(event.target.value)} disabled={!!deletingId} />
      {needsDamageProof && (chargeProof
        ? <div className="flex items-center gap-3 rounded-xl border border-border p-3"><BsFileEarmarkText size={20} aria-hidden="true" className="shrink-0 text-muted-foreground" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-foreground">{chargeProof.name}</p><p className="text-xs text-muted-foreground">{(chargeProof.size / 1024 / 1024).toFixed(2)} MB</p></div><Button icon={FiX} isIconOnly variant="ghost" aria-label="Remove bill or quote" onClick={() => setChargeProof(null)} disabled={!!deletingId} /></div>
        : <ImageUpload uid="charge-proof" label="Bill or quote" description="The actual cost of the repair or replacement. ContCave approves it before the customer is asked to pay." required onChange={() => undefined} values={[]} onFilesChange={(files) => setChargeProof(files[0] ?? null)} allowedTypes={[...DAMAGE_PROOF_TYPES]} maxSize={DAMAGE_PROOF_MAX_BYTES} multiple={false} uploadLabel="Upload PDF or photo" icon={BsFileEarmarkText} className="w-full min-h-32 p-4 border border-border" />)}
    </div>} actionLabel={editingChargeId ? "Update Charge" : needsDamageProof ? "Send for approval" : "Send Payment Link"} actionDisabled={!chargeName.trim() || chargeQty < 1 || chargeUnitPrice < 1 || (chargeType === "DAMAGE" && !chargeNote.trim()) || (needsDamageProof && !chargeProof)} />}
  </>;
}

export default ReservationsClient;
