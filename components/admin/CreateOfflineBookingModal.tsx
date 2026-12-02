"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiCreditCard,
  FiHome,
  FiLayers,
  FiPackage,
  FiPieChart,
  FiUser,
} from "react-icons/fi";
import { toast } from "sonner";

import {
  createAdminOfflineBookingAction,
  getAdminStudioForOfflineBookingAction,
  getAdminStudiosForOfflineBookingAction,
} from "@/app/actions/adminBookingActions";
import PayoutBreakdownTable from "@/components/admin/PayoutBreakdownTable";
import GstStateSelect from "@/components/inputs/GstStateSelect";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Checkbox from "@/components/ui/Checkbox";
import DatePicker from "@/components/ui/DatePicker";
import { DetailLabel } from "@/components/ui/DetailList";
import Input from "@/components/ui/Input";
import Pill from "@/components/ui/Pill";
import Select, { SelectOption } from "@/components/ui/Select";
import Skeleton from "@/components/ui/Skeleton";
import Textarea from "@/components/ui/Textarea";
import ToggleChip from "@/components/ui/ToggleChip";
import { GST_PERCENT, PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import type { AdminStudioOption, AdminStudioSummary, OfflineBookingCreationResult } from "@/lib/admin/offlineBooking";
import { computePayoutBreakdown, panFromGstin, principalBreakdown } from "@/lib/payout/breakdown";
import { addGst, calculateSetPricing } from "@/lib/pricing";
import { cn, formatINR } from "@/lib/utils";
import {
  CreateAdminOfflineBookingInput,
  createAdminOfflineBookingSchema,
  offlineBookingNeedsRecipientAddress,
} from "@/schemas/offlineBooking";

interface CreateOfflineBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const PAYMENT_METHOD_OPTIONS: SelectOption[] = [
  { value: "Bank Transfer (NEFT/RTGS/IMPS)", label: "Bank transfer (NEFT / RTGS / IMPS)" },
  { value: "UPI (GPay/PhonePe/Paytm)", label: "UPI (Google Pay / PhonePe / Paytm)" },
  { value: "Cash", label: "Cash" },
  { value: "Credit/Debit Card (POS)", label: "Credit / debit card (card machine / POS)" },
  { value: "Cheque", label: "Cheque / demand draft" },
  { value: "Other Offline Method", label: "Other offline method" },
];

const PAYMENT_TERMS_PRESETS = [
  "100% advance payment received offline",
  "50% advance received, balance payable on shoot day",
  "Full payment settled post-shoot",
  "Net 15 days payment terms",
];

const TIME_OPTIONS: SelectOption[] = Array.from({ length: 48 }, (_, i) => {
  const totalMinutes = i * 30;
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  const timeStr = `${String(displayHour).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${period}`;
  return { value: timeStr, label: timeStr };
});

function calculateEndTime(startTime: string, hours: number): string {
  const match = startTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return startTime;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "PM" && hour < 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;

  const totalMinutes = hour * 60 + minute + Math.round(hours * 60);
  const endHour24 = Math.floor(totalMinutes / 60) % 24;
  const endMinute = totalMinutes % 60;
  const endPeriod = endHour24 >= 12 ? "PM" : "AM";
  const endDisplayHour = endHour24 === 0 ? 12 : endHour24 > 12 ? endHour24 - 12 : endHour24;

  return `${String(endDisplayHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")} ${endPeriod}`;
}

/**
 * Shared across mounts so the studio selector is only built once per page session.
 * Creating a booking refreshes both, since the new reservation can change availability.
 */
let studioCache: AdminStudioSummary[] | null = null;
const studioDetailCache = new Map<string, AdminStudioOption>();

function resetStudioCaches() {
  studioCache = null;
  studioDetailCache.clear();
}

/** Matches the studio overview panel, so selecting a studio doesn't shift the dialog. */
function StudioOverviewSkeleton() {
  return (
    <div
      className="rounded-xl border border-border bg-background p-3.5 space-y-3"
      aria-label="Loading studio details"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-44 rounded-md" />
          <Skeleton className="h-3 w-60 rounded" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>

      {/* Host, phone, email, bank, GSTIN, property state */}
      <div className="grid gap-3 pt-2 border-t border-border/70 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-2.5 w-16 rounded" />
            <Skeleton className="h-3.5 w-full rounded" />
          </div>
        ))}
      </div>

      {/* Configured sets and packages */}
      <div className="space-y-1.5 border-t border-border/70 pt-2">
        <Skeleton className="h-3 w-40 rounded" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-24 rounded-md" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CreateOfflineBookingModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateOfflineBookingModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [studios, setStudios] = useState<AdminStudioSummary[]>([]);
  const [isLoadingStudios, setIsLoadingStudios] = useState(false);
  const [selectedStudio, setSelectedStudio] = useState<AdminStudioOption | null>(null);
  // The id the selector is showing, which is set before its details finish loading.
  const [selectedStudioId, setSelectedStudioId] = useState<string | null>(null);
  const [isLoadingStudio, setIsLoadingStudio] = useState(false);
  const [selectedSetIds, setSelectedSetIds] = useState<string[]>([]);
  const [showCustomerGst, setShowCustomerGst] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<OfflineBookingCreationResult | null>(null);

  const defaultDate = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<CreateAdminOfflineBookingInput>({
    resolver: zodResolver(createAdminOfflineBookingSchema),
    defaultValues: {
      listingId: "",
      studioName: "",
      studioEmail: "",
      studioAddress: "",
      studioGst: "",
      customerName: "",
      customerPhone: "",
      customerEmail: "",
      customerGst: "",
      customerStateCode: "",
      customerAddress: "",
      customerCompanyName: "",
      customerBillingAddress: "",
      bookingDate: defaultDate,
      startTime: "10:00 AM",
      endTime: "02:00 PM",
      bookingType: "HOURLY",
      packageId: "",
      packageName: "",
      setIds: [],
      hoursBooked: 4,
      price: 4000,
      paymentMadeVia: "Bank Transfer (NEFT/RTGS/IMPS)",
      paymentTerms: "100% advance payment received offline",
      internalNotes: "",
      commissionPercent: 12,
      nonGstModel: "principal",
      customStudioPrice: null,
      studioPan: "",
      studioHasNoPan: false,
    },
  });

  const watchBookingType = watch("bookingType");
  const watchHoursBooked = watch("hoursBooked");
  const watchStartTime = watch("startTime");
  const watchPrice = watch("price");
  const needsRecipientAddress = offlineBookingNeedsRecipientAddress({ price: watchPrice, customerGst: watch("customerGst") });
  const priceWithGst = Number.isFinite(watchPrice) && watchPrice > 0
    ? addGst(watchPrice)
    : null;

  const watchCommission = watch("commissionPercent");
  const watchNonGstModel = watch("nonGstModel");
  const watchStudioPan = watch("studioPan");
  const watchHasNoPan = watch("studioHasNoPan");
  const watchCustomStudioPrice = watch("customStudioPrice");
  const studioHasGstin = Boolean(selectedStudio?.gstin);
  const isV2Booking = Boolean(selectedStudio?.isV2);

  // Live preview; the server recomputes the same breakdown and stores it with the booking.
  const payoutBreakdown = useMemo(() => {
    if (!selectedStudio || !Number.isFinite(watchPrice) || watchPrice <= 0) return null;
    if (selectedStudio.isV2 && !selectedStudio.gstin) {
      return principalBreakdown({ baseValue: watchPrice, collected: addGst(watchPrice).total, commissionBase: watchPrice, commissionPct: PLATFORM_COMMISSION_PERCENT / 100, propertyStateCode: selectedStudio.propertyStateCode });
    }
    if (selectedStudio.isV2) {
      return computePayoutBreakdown({ baseValue: watchPrice, studioGstin: selectedStudio.gstin, propertyStateCode: selectedStudio.propertyStateCode, fyGrossSoFar: selectedStudio.ownerFyGrossSoFar });
    }
    return computePayoutBreakdown({
      baseValue: watchPrice,
      studioGstin: selectedStudio.gstin || null,
      propertyStateCode: selectedStudio.propertyStateCode,
      nonGstModel: watchNonGstModel,
      studioPan: watchStudioPan,
      studioHasNoPan: watchHasNoPan,
      fyGrossSoFar: selectedStudio.ownerFyGrossSoFar,
      commissionPct: (Number.isFinite(watchCommission) ? watchCommission : 12) / 100,
      customStudioPrice: Number.isFinite(watchCustomStudioPrice) ? watchCustomStudioPrice : null,
    });
  }, [selectedStudio, watchPrice, watchNonGstModel, watchStudioPan, watchHasNoPan, watchCommission, watchCustomStudioPrice]);
  const isBlocked = Boolean(payoutBreakdown?.blockedReason);

  // Fetch available studios when modal opens
  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    setServerError(null);

    // Reopening the dialog reuses the studios already fetched in this session; the list
    // is expensive to build server-side and barely changes between two bookings.
    if (studioCache) {
      setStudios(studioCache);
      return;
    }

    setIsLoadingStudios(true);

    getAdminStudiosForOfflineBookingAction({})
      .then((res) => {
        if (res.success && res.data) {
          studioCache = res.data;
          if (active) setStudios(res.data);
        }
      })
      .catch((err) => {
        console.error("Failed to load studios for offline booking:", err);
      })
      .finally(() => {
        if (active) setIsLoadingStudios(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  // Pure helper to calculate suggested price based on studio rates, sets, and packages
  const calculateSuggestedPrice = (
    targetStudio: AdminStudioOption | null,
    targetBookingType: "HOURLY" | "PACKAGE",
    targetPackageId: string | null | undefined,
    targetSetIds: string[],
    hours: number
  ): number => {
    if (!targetStudio) return 0;

    if (targetBookingType === "PACKAGE") {
      const pkg = targetStudio.packages.find((p) => p.id === targetPackageId);
      if (pkg) return pkg.offeredPrice;
    }

    // Hourly mode:
    if (targetStudio.hasSets && targetStudio.sets.length > 0 && targetSetIds.length > 0) {
      const formattedSets = targetStudio.sets.map((s) => ({
        ...s,
        listingId: targetStudio.id,
        images: [],
        description: null,
        aesthetics: [],
        setFeatures: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));

      const res = calculateSetPricing({
        baseHourlyRate: targetStudio.price,
        durationMinutes: Math.max(1, Math.round(hours * 60)),
        selectedSetIds: targetSetIds,
        sets: formattedSets,
        pricingType: targetStudio.additionalSetPricingType,
        selectedPackage: null,
      });

      return res.subtotal;
    }

    return Math.round((targetStudio.price || 0) * hours);
  };

  // Handle studio selection auto-population. The studio's sets, packages and host payout
  // details are fetched on demand — loading them for every studio on the platform is what
  // used to make this dialog slow to open.
  const handleStudioSelect = async (studioId: string) => {
    setSelectedStudioId(studioId);
    setSelectedStudio(null);
    setServerError(null);

    let studio = studioDetailCache.get(studioId) || null;
    if (!studio) {
      setIsLoadingStudio(true);
      const res = await getAdminStudioForOfflineBookingAction({ listingId: studioId });
      setIsLoadingStudio(false);

      if (!res.success || !res.data) {
        toast.error(res.error || "Couldn't load that studio");
        setSelectedStudioId(null);
        return;
      }
      studio = res.data as AdminStudioOption;
      studioDetailCache.set(studioId, studio);
    }

    setSelectedStudio(studio);

    if (studio) {
      setValue("listingId", studio.id, { shouldValidate: true });
      setValue("studioName", studio.title, { shouldValidate: true });
      setValue("studioEmail", studio.hostEmail, { shouldValidate: true });
      setValue("studioAddress", studio.address, { shouldValidate: true });
      setValue("studioGst", studio.gstin || "", { shouldValidate: true });
      setValue("nonGstModel", "principal");
      setValue("studioPan", "");
      setValue("studioHasNoPan", false);
      setValue("customStudioPrice", null);

      // Default sets: If studio has sets, select all sets (entire studio) by default
      const defaultSetIds = studio.hasSets && studio.sets.length > 0
        ? studio.sets.map((s) => s.id)
        : [];
      setSelectedSetIds(defaultSetIds);
      setValue("setIds", defaultSetIds, { shouldValidate: true });

      // If studio has packages and package mode is selected, select the first package
      if (watchBookingType === "PACKAGE" && studio.packages.length > 0) {
        handlePackageSelect(studio.packages[0].id, studio);
      } else {
        const suggested = calculateSuggestedPrice(
          studio,
          "HOURLY",
          null,
          defaultSetIds,
          watchHoursBooked || 4
        );
        setValue("price", suggested, { shouldValidate: true });
      }
    }
  };

  // Handle package selection
  const handlePackageSelect = (packageId: string, studioOverride?: AdminStudioOption | null) => {
    const studio = studioOverride !== undefined ? studioOverride : selectedStudio;
    setValue("packageId", packageId, { shouldValidate: true });
    if (!studio) return;

    const pkg = studio.packages.find((p) => p.id === packageId);
    if (pkg) {
      setValue("packageName", pkg.title, { shouldValidate: true });
      setValue("hoursBooked", pkg.durationHours, { shouldValidate: true });
      setValue("price", pkg.offeredPrice, { shouldValidate: true });
      setValue("endTime", calculateEndTime(watchStartTime, pkg.durationHours), { shouldValidate: true });

      // If package specifies eligible sets, sync them
      if (pkg.eligibleSetIds && pkg.eligibleSetIds.length > 0) {
        setSelectedSetIds(pkg.eligibleSetIds);
        setValue("setIds", pkg.eligibleSetIds, { shouldValidate: true });
      }
    }
  };

  // Handle set selection toggling
  const handleToggleSet = (setId: string) => {
    if (!selectedStudio) return;

    const isCurrentlySelected = selectedSetIds.includes(setId);
    const newSetIds = isCurrentlySelected
      ? selectedSetIds.filter((id) => id !== setId)
      : [...selectedSetIds, setId];

    setSelectedSetIds(newSetIds);
    setValue("setIds", newSetIds, { shouldValidate: true });

    if (watchBookingType === "HOURLY") {
      const suggested = calculateSuggestedPrice(
        selectedStudio,
        "HOURLY",
        null,
        newSetIds,
        watchHoursBooked || 4
      );
      setValue("price", suggested, { shouldValidate: true });
    }
  };

  const handleSelectAllSets = () => {
    if (!selectedStudio) return;
    const allIds = selectedStudio.sets.map((s) => s.id);
    setSelectedSetIds(allIds);
    setValue("setIds", allIds, { shouldValidate: true });

    if (watchBookingType === "HOURLY") {
      const suggested = calculateSuggestedPrice(
        selectedStudio,
        "HOURLY",
        null,
        allIds,
        watchHoursBooked || 4
      );
      setValue("price", suggested, { shouldValidate: true });
    }
  };

  const handleClearSets = () => {
    setSelectedSetIds([]);
    setValue("setIds", [], { shouldValidate: true });

    if (watchBookingType === "HOURLY" && selectedStudio) {
      const suggested = calculateSuggestedPrice(
        selectedStudio,
        "HOURLY",
        null,
        [],
        watchHoursBooked || 4
      );
      setValue("price", suggested, { shouldValidate: true });
    }
  };

  // Auto-recalculate end time when start time changes
  const handleStartTimeChange = (newStartTime: string) => {
    setValue("startTime", newStartTime, { shouldValidate: true });
    setValue("endTime", calculateEndTime(newStartTime, watchHoursBooked || 4), { shouldValidate: true });
  };

  // Auto-recalculate end time and suggested price when hours change in hourly mode
  const handleHoursChange = (hours: number) => {
    setValue("hoursBooked", hours, { shouldValidate: true });
    setValue("endTime", calculateEndTime(watchStartTime, hours), { shouldValidate: true });
    if (watchBookingType === "HOURLY" && selectedStudio) {
      const suggested = calculateSuggestedPrice(
        selectedStudio,
        "HOURLY",
        null,
        selectedSetIds,
        hours
      );
      setValue("price", suggested, { shouldValidate: true });
    }
  };

  const onSubmit = async (data: CreateAdminOfflineBookingInput) => {
    setServerError(null);

    startTransition(async () => {
      try {
        const res = await createAdminOfflineBookingAction(data);

        if (!res.success) {
          setServerError(res.error || "Failed to create booking");
          toast.error(res.error || "Failed to create booking");
          return;
        }

        const details = res.data as OfflineBookingCreationResult;
        toast.success(`Booking ${details.bookingId} created.`, { duration: 5000 });

        resetStudioCaches();
        setCreated(details);
        router.refresh();
      } catch (err) {
        const message = err instanceof Error ? err.message : "An unexpected error occurred";
        setServerError(message);
        toast.error(message);
      }
    });
  };

  const resetForm = () => {
    reset();
    setSelectedStudio(null);
    setSelectedStudioId(null);
    setSelectedSetIds([]);
    setShowCustomerGst(false);
    setServerError(null);
  };

  const handleClose = () => {
    if (created) {
      setCreated(null);
      resetForm();
      onSuccess?.();
    }
    onClose();
  };

  const studioOptions: SelectOption[] = useMemo(() => {
    return studios.map((s) => ({
      value: s.id,
      label: `${s.title} — ${s.hostName || "Host"} (${s.address})`,
    }));
  }, [studios]);

  const packageOptions: SelectOption[] = useMemo(() => {
    if (!selectedStudio || selectedStudio.packages.length === 0) return [];
    return selectedStudio.packages.map((p) => ({
      value: p.id,
      label: `${p.title} (${p.durationHours}h) — ${formatINR(p.offeredPrice)}`,
    }));
  }, [selectedStudio]);

  const modalBody = (
    <form id="create-offline-booking-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {serverError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-danger-text">
          <FiAlertCircle className="mt-0.5 shrink-0" size={16} />
          <span>{serverError}</span>
        </div>
      )}

      {/* SECTION 1: STUDIO SELECTION & OVERVIEW */}
      <section className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FiHome size={15} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">1. Studio selection</h3>
            <p className="text-xs text-muted-foreground">Select a verified studio from the ContCave platform</p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <Select
              id="studioSelect"
              label="Select studio from platform"
              required
              isSearchable
              placeholder={isLoadingStudios ? "Loading ContCave studios…" : "Search by studio name, host or location…"}
              options={studioOptions}
              value={selectedStudioId ? studioOptions.find((o) => o.value === selectedStudioId) || null : null}
              onChange={(opt) => {
                const selected = opt as SelectOption | null;
                if (selected?.value) void handleStudioSelect(selected.value);
              }}
              isDisabled={isLoadingStudios || isLoadingStudio || isPending}
              error={errors.listingId?.message}
            />
          </div>

          {isLoadingStudio ? (
            <StudioOverviewSkeleton />
          ) : selectedStudio ? (
            <div className="rounded-xl border border-border bg-background p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-sm text-foreground">{selectedStudio.title}</h4>
                  <p className="text-xs text-muted-foreground mt-0.5">{selectedStudio.address}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Pill label={`${formatINR(selectedStudio.price)}/hr`} variant="neutral" size="xs" />
                  {selectedStudio.hasSets && selectedStudio.sets.length > 0 && (
                    <Pill label={`${selectedStudio.sets.length} sets`} variant="secondary" size="xs" />
                  )}
                  {selectedStudio.packages.length > 0 && (
                    <Pill label={`${selectedStudio.packages.length} packages`} variant="neutral" size="xs" />
                  )}
                </div>
              </div>

              {/* OWNER & BANKING DETAILS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-border text-xs">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Space owner / host:</span>
                  <span className="font-medium text-foreground inline-flex items-center gap-1.5 mt-0.5">
                    {selectedStudio.hostName || "Host"}
                    {selectedStudio.hostIsVerified && (
                      <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        Verified
                      </span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Owner phone:</span>
                  <span className="font-medium text-foreground mt-0.5 block">
                    {selectedStudio.hostPhone || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Owner email:</span>
                  <span className="mt-0.5 block wrap-break-word font-medium text-foreground">
                    {selectedStudio.hostEmail || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Bank / payout info:</span>
                  <span className="font-medium text-foreground mt-0.5 block">
                    {selectedStudio.bankAccountLast4 ? (
                      <span className="font-mono text-[11px]">
                        ••••{selectedStudio.bankAccountLast4} {selectedStudio.bankIfsc ? `(${selectedStudio.bankIfsc})` : ""}
                      </span>
                    ) : (
                      <span className="text-muted-foreground italic text-[11px]">No bank added</span>
                    )}
                  </span>
                </div>
              </div>

              {/* STUDIO GSTIN & STATE */}
              <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Studio GSTIN:{" "}
                  <span className="font-mono text-foreground font-medium">
                    {selectedStudio.gstin || "Non-GST / None"}
                  </span>
                </span>
                <span className="text-muted-foreground text-[11px]">
                  Property state: <span className="font-mono text-foreground font-medium">{selectedStudio.propertyStateCode ?? "Missing"}</span>
                </span>
              </div>
              {selectedStudio.gstin && selectedStudio.gstOwner !== "STUDIO" && (
                <p className="rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning-text">
                  No company name on file for this GSTIN, so the invoice will be issued by ContCave. Ask the host to add it under Dashboard → Payments.
                </p>
              )}

              {/* CONFIGURED SETS DETAILS */}
              {selectedStudio.hasSets && selectedStudio.sets.length > 0 && (
                <div className="pt-2 border-t border-border/70 text-xs">
                  <div className="flex items-center gap-1 text-muted-foreground font-medium mb-1.5">
                    <FiLayers size={13} className="text-primary" />
                    <span>Configured studio sets ({selectedStudio.sets.length}):</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedStudio.sets.map((s) => (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/30 px-2 py-0.5 text-[11px] text-foreground"
                      >
                        <span className="font-medium">{s.name}</span>
                        <span className="text-muted-foreground">
                          ({selectedStudio.setsHaveSamePrice && selectedStudio.unifiedSetPrice
                            ? `${formatINR(selectedStudio.unifiedSetPrice)}/hr`
                            : `${formatINR(s.price)}/hr`})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* CONFIGURED PACKAGES DETAILS */}
              {selectedStudio.packages.length > 0 && (
                <div className="pt-2 border-t border-border/70 text-xs">
                  <div className="flex items-center gap-1 text-muted-foreground font-medium mb-1.5">
                    <FiPackage size={13} className="text-primary" />
                    <span>Configured studio packages ({selectedStudio.packages.length}):</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedStudio.packages.map((pkg) => (
                      <span
                        key={pkg.id}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/30 px-2 py-0.5 text-[11px] text-foreground"
                      >
                        <span className="font-medium">{pkg.title}</span>
                        <span className="text-muted-foreground">
                          ({pkg.durationHours}h — {formatINR(pkg.offeredPrice)})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-3.5 text-center text-xs text-muted-foreground">
              Please choose a studio from the dropdown above to load its sets, packages, and auto-populate rates.
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: CUSTOMER DETAILS */}
      <section className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FiUser size={15} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              2. Customer details
            </h3>
            <p className="text-xs text-muted-foreground">
              Add an email to send the payment receipt and tax invoice, and a phone for WhatsApp. Leave them blank to skip.
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="customerName"
              label="Customer name"
              register={register("customerName")}
              error={errors.customerName?.message}
              disabled={isPending}
              placeholder="Full name"
            />
            <Input
              id="customerPhone"
              label="Customer phone (for WhatsApp)"
              register={register("customerPhone")}
              error={errors.customerPhone?.message}
              disabled={isPending}
              placeholder="e.g. 9876543210"
              description="Blank = no WhatsApp"
            />
            <Input
              id="customerEmail"
              label="Customer email"
              type="email"
              register={register("customerEmail")}
              error={errors.customerEmail?.message}
              disabled={isPending}
              placeholder="client@example.com"
              description="Blank = no emails"
            />
            <Controller
              name="customerStateCode"
              control={control}
              render={({ field }) => (
                <GstStateSelect
                  id="customerStateCode"
                  label="Customer state"
                  required
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.customerStateCode?.message}
                />
              )}
            />
          </div>

          {needsRecipientAddress && (
            <Textarea
              id="customerAddress"
              label="Customer address"
              required
              autoComplete="street-address"
              maxLength={500}
              placeholder="House, street, area, city, PIN code"
              {...register("customerAddress")}
              error={errors.customerAddress?.message}
              disabled={isPending}
            />
          )}

          <div>
            <Checkbox
              id="toggleCustomerGst"
              label="Add customer GST details (for tax invoice)"
              checked={showCustomerGst}
              onCheckedChange={(checked) => {
                setShowCustomerGst(checked);
                if (!checked) {
                  setValue("customerGst", "");
                  setValue("customerCompanyName", "");
                  setValue("customerBillingAddress", "");
                }
              }}
              disabled={isPending}
            />

            {showCustomerGst && (
              <div className="mt-3 space-y-3 rounded-lg border border-border/80 bg-background/60 p-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    id="customerGst"
                    label="Customer GSTIN"
                    register={register("customerGst")}
                    error={errors.customerGst?.message}
                    disabled={isPending}
                    placeholder="e.g. 07BBBBB1111B1Z2"
                  />
                  <Input
                    id="customerCompanyName"
                    label="Company / firm name"
                    register={register("customerCompanyName")}
                    error={errors.customerCompanyName?.message}
                    disabled={isPending}
                    placeholder="Registered business name"
                  />
                </div>
                <Input
                  id="customerBillingAddress"
                  label="Customer billing address"
                  register={register("customerBillingAddress")}
                  error={errors.customerBillingAddress?.message}
                  disabled={isPending}
                  placeholder="Registered billing address for invoice"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: BOOKING SCHEDULE & PRICING */}
      <section className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FiClock size={15} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">3. Booking schedule & price</h3>
            <p className="text-xs text-muted-foreground">Specify the session duration and agreed booking price</p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Controller
              name="bookingDate"
              control={control}
              render={({ field }) => (
                <DatePicker
                  id="bookingDate"
                  label="Booking date"
                  required
                  value={field.value}
                  onChange={(val) => field.onChange(val)}
                  error={errors.bookingDate?.message}
                  disabled={isPending}
                  size="sm"
                />
              )}
            />

            <Controller
              name="bookingType"
              control={control}
              render={({ field }) => (
                <Select
                  id="bookingType"
                  label="Booking mode"
                  required
                  options={[
                    { value: "HOURLY", label: "Hourly booking" },
                    { value: "PACKAGE", label: "Package booking" },
                  ]}
                  value={
                    field.value === "PACKAGE"
                      ? { value: "PACKAGE", label: "Package booking" }
                      : { value: "HOURLY", label: "Hourly booking" }
                  }
                  onChange={(opt) => {
                    const selected = opt as SelectOption | null;
                    const nextVal = (selected?.value as "HOURLY" | "PACKAGE") || "HOURLY";
                    field.onChange(nextVal);
                    if (nextVal === "PACKAGE" && selectedStudio && selectedStudio.packages.length > 0) {
                      handlePackageSelect(selectedStudio.packages[0].id);
                    } else if (nextVal === "HOURLY" && selectedStudio) {
                      const suggested = calculateSuggestedPrice(
                        selectedStudio,
                        "HOURLY",
                        null,
                        selectedSetIds,
                        watchHoursBooked || 4
                      );
                      setValue("price", suggested, { shouldValidate: true });
                    }
                  }}
                  isDisabled={isPending}
                />
              )}
            />

            {watchBookingType === "PACKAGE" ? (
              packageOptions.length > 0 ? (
                <Controller
                  name="packageId"
                  control={control}
                  render={({ field }) => (
                    <Select
                      id="packageId"
                      label="Select package"
                      required
                      options={packageOptions}
                      value={packageOptions.find((p) => p.value === field.value) || null}
                      onChange={(opt) => {
                        const selected = opt as SelectOption | null;
                        if (selected?.value) handlePackageSelect(selected.value);
                      }}
                      isDisabled={isPending}
                      error={errors.packageId?.message}
                    />
                  )}
                />
              ) : (
                <Input
                  id="packageName"
                  label="Package name"
                  required
                  register={register("packageName")}
                  error={errors.packageName?.message}
                  disabled={isPending}
                  placeholder="e.g. 8-hour full day shoot"
                  description="This studio has no pre-set packages"
                />
              )
            ) : (
              <Input
                id="hoursBooked" placeholder="e.g. 4"
                label="Duration (hours)"
                type="number"
                step="0.5"
                min="0.5"
                required
                register={register("hoursBooked", { valueAsNumber: true })}
                error={errors.hoursBooked?.message}
                disabled={isPending}
                onChange={(e) => handleHoursChange(Number(e.target.value))}
              />
            )}
          </div>

          {/* DEDICATED SETS SELECTION (When studio has configured sets) */}
          {selectedStudio && selectedStudio.hasSets && selectedStudio.sets.length > 0 && (
            <div className="rounded-xl border border-border/80 bg-background/60 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <FiLayers size={14} className="text-primary" />
                  <span>Select sets for this booking</span>
                  <span className="text-muted-foreground font-normal">
                    ({selectedSetIds.length} of {selectedStudio.sets.length} selected)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="link" size="sm" className="text-[11px] text-primary hover:text-primary/70" onClick={handleSelectAllSets} disabled={isPending} label="Entire studio (all sets)" />
                  <span className="text-muted-foreground text-xs">•</span>
                  <Button variant="link" size="sm" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={handleClearSets} disabled={isPending} label="Clear" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {selectedStudio.sets.map((set) => {
                  const isSelected = selectedSetIds.includes(set.id);
                  const displayRate = selectedStudio.setsHaveSamePrice && selectedStudio.unifiedSetPrice
                    ? selectedStudio.unifiedSetPrice
                    : set.price;

                  return (
                    <div
                      key={set.id}
                      onClick={() => !isPending && handleToggleSet(set.id)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors select-none text-xs",
                        isSelected
                          ? "border-primary bg-primary/5 text-foreground font-medium"
                          : "border-border bg-background text-muted-foreground hover:border-foreground/30"
                      )}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Checkbox
                          id={`set-${set.id}`}
                          checked={isSelected}
                          onCheckedChange={() => handleToggleSet(set.id)}
                          disabled={isPending}
                        />
                        <span className="truncate">{set.name}</span>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-foreground font-mono">
                        {formatINR(displayRate)}/hr
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Sets selection automatically suggests the booking rate, but the final price remains fully editable below.
              </p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Controller
              name="startTime"
              control={control}
              render={({ field }) => (
                <Select
                  id="startTime"
                  label="Start time"
                  required
                  options={TIME_OPTIONS}
                  value={TIME_OPTIONS.find((t) => t.value === field.value) || null}
                  onChange={(opt) => {
                    const selected = opt as SelectOption | null;
                    if (selected?.value) handleStartTimeChange(selected.value);
                  }}
                  isDisabled={isPending}
                />
              )}
            />

            <Controller
              name="endTime"
              control={control}
              render={({ field }) => (
                <Select
                  id="endTime"
                  label="End time (auto-calculated)"
                  required
                  options={TIME_OPTIONS}
                  value={TIME_OPTIONS.find((t) => t.value === field.value) || null}
                  onChange={(opt) => {
                    const selected = opt as SelectOption | null;
                    field.onChange(selected?.value || "");
                  }}
                  isDisabled={isPending}
                />
              )}
            />

            <Input
              id="price" placeholder="e.g. 5000"
              label="Agreed price (₹ INR, excl. GST)"
              type="number"
              required
              formatPrice
              register={register("price", { valueAsNumber: true })}
              error={errors.price?.message}
              disabled={isPending}
              description={priceWithGst
                ? `+ ${GST_PERCENT}% GST ${formatINR(priceWithGst.gstAmount)} · Customer pays ${formatINR(priceWithGst.total)}`
                : "Pre-filled based on selection, but freely editable"}
            />
          </div>
        </div>
      </section>

      {/* SECTION 4: PAYMENT TERMS & INTERNAL INFO */}
      <section className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FiCreditCard size={15} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">4. Payment terms & internal notes</h3>
            <p className="text-xs text-muted-foreground">Internal payment tracking and offline payment terms</p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Controller
              name="paymentMadeVia"
              control={control}
              render={({ field }) => (
                <Select
                  id="paymentMadeVia"
                  label="Payment made via"
                  required
                  options={PAYMENT_METHOD_OPTIONS}
                  value={PAYMENT_METHOD_OPTIONS.find((o) => o.value === field.value) || null}
                  onChange={(opt) => {
                    const selected = opt as SelectOption | null;
                    field.onChange(selected?.value || "");
                  }}
                  isDisabled={isPending}
                />
              )}
            />

            <div>
              <Input
                id="paymentTerms"
                label="Payment terms"
                required
                register={register("paymentTerms")}
                error={errors.paymentTerms?.message}
                disabled={isPending}
                placeholder="e.g. 100% advance received offline"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {PAYMENT_TERMS_PRESETS.map((preset) => (
                  <ToggleChip key={preset} size="xs" onClick={() => setValue("paymentTerms", preset, { shouldValidate: true })}>
                    {preset}
                  </ToggleChip>
                ))}
              </div>
            </div>
          </div>

          <Textarea
            id="internalNotes"
            label="Internal notes (optional)"
            placeholder="e.g. Booking taken directly via studio manager phone call. Payment verified via bank statement."
            {...register("internalNotes")}
            disabled={isPending}
            rows={2}
          />
        </div>
      </section>

      {/* SECTION 5: PAYOUT BREAKDOWN */}
      <section className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FiPieChart size={15} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">5. Payout breakdown</h3>
            <p className="text-xs text-muted-foreground">Commission, GST, TCS and TDS, and what the studio receives. Saved with the booking.</p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {isV2Booking ? null : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="commissionPercent" placeholder="e.g. 12"
              label="Commission %"
              type="number"
              step="0.5"
              min="0"
              required
              register={register("commissionPercent", { valueAsNumber: true })}
              error={errors.commissionPercent?.message}
              disabled={isPending}
            />

            {selectedStudio && !studioHasGstin ? (
              <>
                <Controller
                  name="nonGstModel"
                  control={control}
                  render={({ field }) => {
                    const options: SelectOption[] = [
                      { value: "principal", label: "B · principal (we resell at 88%)" },
                      { value: "passthrough", label: "C · pass-through (what-if only)" },
                    ];
                    return (
                      <Select
                        id="nonGstModel"
                        label="Non-GST studio model"
                        required
                        options={options}
                        value={options.find((o) => o.value === field.value) || null}
                        onChange={(opt) => field.onChange((opt as SelectOption | null)?.value || "principal")}
                        isDisabled={isPending}
                        error={errors.nonGstModel?.message}
                      />
                    );
                  }}
                />
                <Input
                  id="studioPan"
                  label="Studio PAN"
                  register={register("studioPan")}
                  error={errors.studioPan?.message}
                  disabled={isPending || watchHasNoPan}
                  placeholder="ABCDE1234F"
                  description="Sets the 194C rate: 1% individual/HUF, 2% others"
                />
              </>
            ) : selectedStudio ? (
              <div className="sm:col-span-2 text-xs text-muted-foreground self-center">
                GST studio (model A). PAN read from the GSTIN:{" "}
                <span className="font-mono text-foreground">{panFromGstin(selectedStudio.gstin) || "unreadable"}</span>
              </div>
            ) : null}
          </div>
          )}

          {selectedStudio && !studioHasGstin && !isV2Booking ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {watchNonGstModel === "principal" ? (
                <Input
                  id="customStudioPrice" placeholder="e.g. 4500"
                  label="Custom studio price (optional)"
                  type="number"
                  formatPrice
                  register={register("customStudioPrice", {
                    setValueAs: (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
                  })}
                  error={errors.customStudioPrice?.message}
                  disabled={isPending}
                  description="Overrides the booking value for the studio's share"
                />
              ) : <div />}
              <div className="sm:col-span-2 self-center">
                <Checkbox
                  id="studioHasNoPan"
                  label="Studio has no PAN (TDS at 20%)"
                  checked={Boolean(watchHasNoPan)}
                  onCheckedChange={(checked) => {
                    setValue("studioHasNoPan", checked, { shouldValidate: true });
                    if (checked) setValue("studioPan", "", { shouldValidate: true });
                  }}
                  disabled={isPending}
                />
              </div>
            </div>
          ) : null}

          {payoutBreakdown ? (
            <>
              <PayoutBreakdownTable breakdown={payoutBreakdown} v2={isV2Booking} />
              <p className="text-[11px] text-muted-foreground">
                Booked through ContCave by this studio owner so far this FY: {formatINR(selectedStudio?.ownerFyGrossSoFar ?? 0)} (ex-GST), used for the TDS thresholds.
              </p>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-3.5 text-center text-xs text-muted-foreground">
              Select a studio and enter a price to see the payout breakdown.
            </div>
          )}
        </div>
      </section>

      {/* FOOTER ACTIONS */}
      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <Button
          type="button"
          label="Cancel"
          outline
          onClick={handleClose}
          disabled={isPending}
        />
        <Button
          type="submit"
          label={isPending ? "Creating booking…" : "Create booking"}
          disabled={isPending || isBlocked}
        />
      </div>
    </form>
  );

  const successBody = created ? (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 p-4">
        <FiCheckCircle className="mt-0.5 shrink-0 text-success" size={18} />
        <div className="text-sm">
          <div className="font-semibold text-foreground">Booking {created.bookingId} created</div>
          <div className="mt-0.5 text-muted-foreground">
            The tax invoice is issued when the booking ends.
          </div>
        </div>
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <DetailLabel>Receipt email</DetailLabel>
          <div className="mt-0.5 text-foreground">
            {!created.customerEmailProvided ? "Not sent: no customer email" : created.emailSent ? "Sent to the customer" : "Not sent yet; retry from Failures"}
          </div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <DetailLabel>WhatsApp</DetailLabel>
          <div className="mt-0.5 text-foreground">
            {!created.customerPhoneProvided ? "Not sent: no customer phone" : created.whatsappSent ? "Sent to the customer" : "Not sent"}
          </div>
        </div>
      </div>

      <div>
        <DetailLabel className="mb-2">Payout breakdown (saved)</DetailLabel>
        <PayoutBreakdownTable breakdown={created.payoutBreakdown} v2={isV2Booking} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        <Button label="Done" fit onClick={handleClose} />
      </div>
    </div>
  ) : null;

  return (
    <Modal
      isOpen={isOpen}
      onCloseAction={handleClose}
      title={created ? "Booking created" : "Create booking"}
      customWidth="max-w-4xl"
      body={successBody ?? modalBody}
    />
  );
}
