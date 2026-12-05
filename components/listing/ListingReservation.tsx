"use client";

import { Cashfree, load } from "@cashfreepayments/cashfree-js";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { FaBolt } from "react-icons/fa";

import { updateUser } from "@/app/actions/updateUser";
import Calendar from "@/components/inputs/Calendar";
import TimeSlotPicker from "@/components/inputs/TimeSlotPicker";
import BookingSummaryModal, { type GuestCheckoutDetails, type InvoiceRecipient, type ShootDetails } from "@/components/modals/BookingSummaryModal";
import PhoneModal from "@/components/modals/PhoneModal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import Pill from "@/components/ui/Pill";
import Skeleton from "@/components/ui/Skeleton";
import { GST_PERCENT } from "@/constants/gst";
import useUIStore from "@/hooks/useUIStore";
import {
  trackAddPaymentInfo,
  trackBeginCheckout,
  trackCheckoutStep,
  trackDateSelection,
  type TrackedStudio,
  trackTimeSelection,
} from "@/lib/analytics/tracking";
import { minimumBookingMinutes } from "@/lib/booking/dayAvailability";
import { normalizePhone } from "@/lib/phone";
import { addGst } from "@/lib/pricing";
import { istToDateOnly } from "@/lib/scheduling";
import { pluralize } from "@/lib/strings";
import { cn, formatINR } from "@/lib/utils";
import { Package } from "@/types/package";
import {
  ReservationOperationalTimings,
  TimeHM,
  TimeLabel,
} from "@/types/scheduling";
import {
  AdditionalSetPricingType,
  ListingSet,
  SetPricingResult,
} from "@/types/set";

interface SafeReservation {
  startDate: Date | string;
  startTime: string;
  endTime: string;
  setIds?: string[];
}

const INR = { format: formatINR };

type Addon = { price: number; qty?: number };

type GSTDetails = {
  companyName: string;
  gstin: string;
  billingAddress: string;
};

type LocalTimes = { start: TimeLabel | null; end: TimeLabel | null };

type Props = {
  listingId: string;
  price: number;
  totalPrice?: number;
  platformFee?: number;
  time: number;
  setSelectDateAction: (value: Date | null) => void;
  selectedDate: Date | null;
  setSelectTimeSlotsAction: (value: [TimeLabel | null, TimeLabel | null]) => void;
  selectedTime: [TimeLabel | null, TimeLabel | null];
  disabled?: boolean;
  availabilityLoading?: boolean;
  disabledDates: Date[];
  disabledStartTimes: readonly TimeHM[];
  disabledEndTimes: readonly TimeHM[];
  operationalTimings: ReservationOperationalTimings;
  instantBooking: boolean;
  selectedAddons?: Addon[];
  currentUserPhone?: string | null;
  currentUserName?: string | null;
  isAuthenticated: boolean;
  businessInvoicesBlocked?: boolean;
  minBookingHours?: number;
  reservations?: SafeReservation[];

  selectedPackage?: Package | null;

  hasSets?: boolean;
  sets?: ListingSet[];

  additionalSetPricingType?: AdditionalSetPricingType | null;

  selectedSetIds?: string[];
  pricingResult?: SetPricingResult | null;

  selectedPackageId?: string | null;
  setSelectionError?: string | null;
  slotError?: string | null;
  contcaveNote?: string | null;
  maximumPax?: number | null;
  trackingStudio?: TrackedStudio;
  includedEquipmentLabel?: string | null;
  extraHourPrice?: number;
};

let cashfreePromise: Promise<Cashfree | null> | null = null;
function getCashfree(mode: "sandbox" | "production") {
  if (!cashfreePromise) {
    cashfreePromise = load({ mode });
  }
  return cashfreePromise;
}

const clampRound = (n: number) => Math.max(0, Math.round(n || 0));
const isValidDate = (d: unknown): d is Date =>
  d instanceof Date && !Number.isNaN(d.getTime());

const parseLabel = (label: string) => {
  const m = label.match(/^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i);
  if (!m) return { hours: 0, minutes: 0 };
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const period = m[3].toUpperCase();
  if (period === "PM" && h < 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return { hours: h, minutes: min };
};

const formatLabel = (d: Date): TimeLabel => {
  let h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${ampm}` as TimeLabel;
};

export default function ListingReservation({
  listingId,
  price,
  totalPrice,
  platformFee = 0,
  time,
  setSelectDateAction,
  selectedDate,
  setSelectTimeSlotsAction,
  selectedTime,
  disabled = false,
  availabilityLoading = false,
  disabledDates,
  disabledStartTimes,
  disabledEndTimes,
  operationalTimings,
  instantBooking,
  selectedAddons = [],
  currentUserPhone = null,
  currentUserName = null,
  isAuthenticated,
  businessInvoicesBlocked = false,
  minBookingHours,

  selectedPackage = null,

  hasSets = false,

  additionalSetPricingType = null,

  selectedSetIds = [],
  pricingResult = null,

  selectedPackageId = null,
  setSelectionError = null,
  slotError = null,
  contcaveNote = null,
  maximumPax = null,
  trackingStudio,
  includedEquipmentLabel = null,
  extraHourPrice = 0,
}: Props) {
  const uiStore = useUIStore();

  const [localTimes, setLocalTimes] = useState<LocalTimes>({
    start: selectedTime?.[0] ?? null,
    end: selectedTime?.[1] ?? null,
  });
  const [hasPickedDate, setHasPickedDate] = useState<boolean>(
    Boolean(selectedDate)
  );
  const [isPaying, setIsPaying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneInput, setPhoneInput] = useState(currentUserPhone ?? "");
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState<string>(
    currentUserPhone ?? ""
  );
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [gstDetails, setGstDetails] = useState<GSTDetails>({
    companyName: "",
    gstin: "",
    billingAddress: "",
  });

  const mountedRef = useRef(true);
  const inflight = useRef<AbortController | null>(null);
  const revealAlert = useCallback((node: HTMLParagraphElement | null) => {
    node?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);
  const sectionId = useId();

  const selectedStartLabel = selectedTime?.[0];
  useEffect(() => {
    if (selectedPackage && selectedStartLabel && selectedDate) {
      const startLabel = selectedStartLabel;
      const { hours, minutes } = parseLabel(startLabel!);
      const startDate = new Date(selectedDate);
      startDate.setHours(hours, minutes, 0, 0);

      const endDate = new Date(startDate);
      endDate.setHours(
        endDate.getHours() + Number(selectedPackage.durationHours || 0)
      );
      const endLabel = formatLabel(endDate);

      setLocalTimes({ start: startLabel, end: endLabel });
    }
  }, [selectedPackage, selectedStartLabel, selectedDate]);

  const selStart = (selectedTime?.[0] as TimeLabel | null) ?? null;
  const selEnd = (selectedTime?.[1] as TimeLabel | null) ?? null;
  useEffect(() => {
    if (selectedPackage && selStart && selectedDate) return;
    setLocalTimes({ start: selStart, end: selEnd });
  }, [selStart, selEnd, selectedPackage, selectedDate]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inflight.current?.abort();
    };
  }, []);

  const ltStart = localTimes.start;
  const ltEnd = localTimes.end;
  useEffect(() => {
    setSelectTimeSlotsAction([ltStart, ltEnd]);
  }, [ltStart, ltEnd, setSelectTimeSlotsAction]);

  const safeHours = useMemo(
    () => (Number.isFinite(time) && time > 0 ? time : 0),
    [time]
  );

  const bookingFee = useMemo(() => {
    if (selectedPackage) {
      return clampRound(
        Number(selectedPackage.offeredPrice || 0) + Number(selectedPackage.fixedAddOn || 0)
      );
    }
    if (hasSets && pricingResult) return pricingResult.subtotal;
    return price * Math.ceil(safeHours);
  }, [selectedPackage, hasSets, pricingResult, price, safeHours]);

  const addonsSum = useMemo(
    () =>
      (selectedAddons || []).reduce((sum, a) => {
        const p = Math.max(0, Number(a?.price) || 0);
        const q = Math.max(0, Number(a?.qty ?? 0));
        return sum + p * q;
      }, 0),
    [selectedAddons]
  );

  const computedTotal = useMemo(
    () => clampRound(bookingFee + addonsSum + clampRound(platformFee || 0)),
    [bookingFee, addonsSum, platformFee]
  );

  const { gstAmount, total: totalWithGst } = useMemo(() => addGst(computedTotal), [computedTotal]);

  const finalTotal = typeof totalPrice === "number" ? clampRound(totalPrice) : totalWithGst;

  const hasValidTime = useMemo(
    () => Boolean(localTimes.start && localTimes.end),
    [localTimes.start, localTimes.end]
  );

  const setValidation = useMemo(() => {
    if (!hasSets) return { valid: true };
    return { valid: !setSelectionError, error: setSelectionError };
  }, [hasSets, setSelectionError]);

  const ready = useMemo(
    () =>
      !disabled &&
      !availabilityLoading &&
      hasPickedDate &&
      hasValidTime &&
      !slotError &&
      !isPaying &&
      setValidation.valid,
    [disabled, availabilityLoading, hasPickedDate, hasValidTime, slotError, isPaying, setValidation.valid]
  );

  const minBookingMinutes = useMemo(
    () => Math.max(
      minimumBookingMinutes(minBookingHours),
      selectedPackage ? Math.max(0, Number(selectedPackage.durationHours || 0)) * 60 : 0
    ),
    [minBookingHours, selectedPackage]
  );

  const bookingDateRange = useMemo(() => {
    const min = istToDateOnly(new Date());
    const max = new Date(min.getFullYear(), min.getMonth(), min.getDate() + 90);
    return { min, max };
  }, []);

  const handleTimeSelect = useCallback(
    (value: TimeLabel | null, field: "start" | "end") => {
      setErr(null);
      if (value && trackingStudio) trackTimeSelection(trackingStudio);
      if (selectedPackage && field === "start") {
        setLocalTimes({ start: value, end: null });
        return;
      }
      setLocalTimes((prev) =>
        field === "start" ? { start: value, end: null } : { ...prev, end: value }
      );
    },
    [selectedPackage, trackingStudio]
  );

  const formatLocalYmd = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const ensurePhone = useCallback(() => {
    const n = normalizePhone(customerPhone);
    if (!n) {
      setPhoneInput("");
      setPhoneError(null);
      setShowPhoneModal(true);
      return false;
    }
    return true;
  }, [customerPhone]);

  const submitPhone = useCallback(async () => {
    const normalized = normalizePhone(phoneInput);
    if (!normalized) {
      setPhoneError("Please enter a valid 10-digit mobile number.");
      return;
    }
    setPhoneSaving(true);
    setPhoneError(null);
    try {
      const result = await updateUser({ phone: normalized });
      if (!result.success) {
        throw new Error(result.error || "Failed to save mobile number.");
      }
      setCustomerPhone(normalized);
      setShowPhoneModal(false);
      if (trackingStudio) trackCheckoutStep({ step: "review_booking", studio: trackingStudio });
      setShowSummaryModal(true);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Unable to save phone. Try again.";
      setPhoneError(msg);
    } finally {
      setPhoneSaving(false);
    }
  }, [phoneInput, trackingStudio]);

  const startPayment = useCallback(
    async (controller: AbortController, billingDetailId: string | null, shootDetails: ShootDetails, recipient: InvoiceRecipient, guest?: GuestCheckoutDetails) => {
      if (!listingId || !selectedDate || !localTimes.start || !localTimes.end)
        return;
      const startDateStr = formatLocalYmd(selectedDate);

      interface PaymentPayload {
        listingId: string;
        startDate: string;
        startTime: string;
        endTime: string;
        totalPrice: number;
        selectedAddons: Addon[];
        instantBooking: boolean;
        billingDetailId?: string | null;
        pax: number;
        shootType?: string;
        customerName?: string;
        customerPhone?: string;
        customerEmail?: string;
        customerStateCode: string;
        customerAddress?: string;
        guestBilling?: GuestCheckoutDetails["billing"];
        setIds?: string[];
        setPackageId?: string | null;
        pricingSnapshot?: unknown;
        selectedPackage?: {
          title: string;
          offeredPrice: number;
          durationHours: number;
        };
      }

      const payload: PaymentPayload = {
        listingId,
        startDate: startDateStr,
        startTime: localTimes.start,
        endTime: localTimes.end,
        totalPrice: finalTotal,
        selectedAddons,
        instantBooking: !!instantBooking,
        billingDetailId,
        pax: shootDetails.pax,
        shootType: shootDetails.shootType,
        customerStateCode: recipient.customerStateCode,
        customerAddress: recipient.customerAddress,
        ...(recipient.customerName ? { customerName: recipient.customerName } : {}),
        ...(guest
          ? {
            customerName: guest.name,
            customerPhone: guest.phone,
            customerEmail: guest.email,
            guestBilling: guest.billing,
          }
          : {}),
      };

      if (selectedPackage) {
        payload.selectedPackage = {
          title: selectedPackage.title,
          offeredPrice: selectedPackage.offeredPrice,
          durationHours: selectedPackage.durationHours,
        };
        payload.setPackageId = selectedPackageId || selectedPackage.id || null;
      }

      if (hasSets && pricingResult) {
        payload.setIds = selectedSetIds;
        payload.pricingSnapshot = pricingResult.breakdown;
      }

      const res = await fetch("/api/payments/cashfree/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const j = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        data?: { tId?: string; paymentSessionId?: string; mode?: "sandbox" | "production"; guestAccess?: string };
        message?: string;
        error?: string;
      };

      const tId = j?.data?.tId;
      const sessionId = j?.data?.paymentSessionId;
      const mode = j?.data?.mode || "sandbox";

      if (!res.ok || !sessionId)
        throw new Error(j?.error || j?.message || "Failed to create reservation");

      if (process.env.NEXT_PUBLIC_E2E_BYPASS_CASHFREE_CHECKOUT === "true" && tId) {
        const simulated = await fetch("/api/payments/cashfree/e2e-complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tid: tId }),
          signal: controller.signal,
        });
        const simulatedJson = (await simulated.json().catch(() => ({}))) as { error?: string; message?: string };
        if (!simulated.ok) {
          throw new Error(simulatedJson.error || simulatedJson.message || "Failed to simulate payment");
        }
        const guestAccess = j?.data?.guestAccess;
        window.location.assign(
          `/payments/cashfree/return?tid=${encodeURIComponent(tId)}${guestAccess ? `&g=${encodeURIComponent(guestAccess)}` : ""}`
        );
        return;
      }

      const cf = await getCashfree(mode);
      if (!cf) throw new Error("Unable to initialize payment gateway");
      await cf.checkout({
        paymentSessionId: sessionId,
        redirectTarget: "_self",
      });
    },
    [
      listingId,
      selectedDate,
      localTimes.start,
      localTimes.end,
      finalTotal,
      selectedAddons,
      instantBooking,
      selectedPackage,
      hasSets,
      pricingResult,
      selectedSetIds,
      selectedPackageId,
    ]
  );

  const handleReserve = useCallback(() => {
    if (!ready) return;
    if (trackingStudio) {
      trackBeginCheckout({
        studio: trackingStudio,
        value: computedTotal,
        tax: gstAmount,
        bookingType: instantBooking ? "instant" : "approval",
      });
    }
    if (isAuthenticated && !ensurePhone()) {
      if (trackingStudio) trackCheckoutStep({ step: "personal_details", studio: trackingStudio });
      return;
    }
    if (trackingStudio) trackCheckoutStep({ step: "review_booking", studio: trackingStudio });

    setShowSummaryModal(true);
  }, [ready, isAuthenticated, ensurePhone, trackingStudio, computedTotal, gstAmount, instantBooking]);

  const handleConfirmModal = useCallback((billingDetailId: string | null, shootDetails: ShootDetails, recipient: InvoiceRecipient, guest?: GuestCheckoutDetails) => {
    setShowSummaryModal(false);
    setIsPaying(true);
    if (trackingStudio) {
      trackAddPaymentInfo({
        studio: trackingStudio,
        value: computedTotal,
        tax: gstAmount,
        bookingType: instantBooking ? "instant" : "approval",
      });
    }
    inflight.current?.abort();
    const controller = new AbortController();
    inflight.current = controller;

    startPayment(controller, billingDetailId, shootDetails, recipient, guest).catch((e) => {
      if (mountedRef.current && e?.name !== "AbortError") {
        setErr(e?.message || "Payment initiation failed. Please try again.");
        setIsPaying(false);
      }
    });
  }, [startPayment, trackingStudio, computedTotal, gstAmount, instantBooking]);

  return (
    <section className="bg-background rounded-xl border border-border/10 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 p-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="whitespace-nowrap text-2xl font-semibold" id={`${sectionId}-title`}>
            {selectedPackage ? INR.format(Number(selectedPackage.offeredPrice || 0)) : INR.format(price)}
            <span className="ml-1 text-base font-normal text-muted-foreground">
              {selectedPackage ? "package" : "/ hour"}
            </span>
          </p>
          {extraHourPrice > 0 && (
            <p className="text-xs text-muted-foreground">Extra hours {INR.format(extraHourPrice)} / hour</p>
          )}
        </div>

        <Pill
          label={instantBooking ? "Instant book" : "Request to book"}
          variant={instantBooking ? "success" : "warning"}
          icon={instantBooking ? FaBolt : undefined}
          className="shrink-0 whitespace-nowrap tracking-normal"
        />
      </div>

      <hr />
      <div className="p-4 pb-0">
        <Heading title="Choose a date" variant="h6" id={`${sectionId}-date-label`} className="scroll-mt-6" />
      </div>
      {availabilityLoading ? (
        <div className="p-4" aria-busy="true" aria-labelledby={`${sectionId}-date-label`}>
          <Skeleton className="h-82 w-full rounded-lg" />
        </div>
      ) : (
        <Calendar
          value={selectedDate ?? null}
          minDate={bookingDateRange.min}
          maxDate={bookingDateRange.max}
          disabledDates={disabledDates}
          onChange={(value) => {
            if (isValidDate(value)) {
              if (trackingStudio) trackDateSelection(trackingStudio);
              setSelectDateAction(value);
              setHasPickedDate(true);
              setErr(null);
            } else {
              setSelectDateAction(null);
              setHasPickedDate(false);
            }
          }}
          aria-labelledby={`${sectionId}-date-label`}
        />
      )}
      <hr />
      <hr />
      {hasSets && (
        <>
          <div className="p-4">
            {!setValidation.valid && (
              <p className="mt-2 text-sm text-danger-text">{setValidation.error}</p>
            )}
          </div>
          <hr />
        </>
      )}
      <div className="p-4 pb-0 flex items-center justify-between font-semibold text-lg">
        <Heading
          title="Pick your time slot"
          variant="h6"
          id={`${sectionId}-time-label`}
        />
      </div>
      <TimeSlotPicker
        onTimeSelect={handleTimeSelect}
        selectedStart={localTimes.start}
        selectedEnd={localTimes.end}
        disabledStartTimes={disabledStartTimes}
        disabledEndTimes={disabledEndTimes}
        selectedDate={selectedDate ?? null}
        operationalTimings={operationalTimings}
        aria-labelledby={`${sectionId}-time-label`}
        minBookingMinutes={minBookingMinutes}
      />
      {slotError && (
        <p className="px-4 pt-2 text-sm text-danger-text" role="alert">{slotError}</p>
      )}
      <hr />

      <div className="px-4 md:py-4">
        <Button
          label={isPaying ? "Redirecting to Cashfree..." : "Reserve and Pay"}
          onClick={handleReserve}
          disabled={!ready}
          loading={isPaying}
          rounded
          className="hidden font-bold text-base py-4 md:flex"
        />
        {!!err && (
          <p ref={revealAlert} className="my-4 scroll-mt-24 scroll-mb-28 md:mb-0 text-sm text-danger-text font-medium bg-destructive/5 p-3 rounded-lg border border-destructive/10" role="alert">
            {err}
          </p>
        )}
      </div>

      <hr />
      <div className="p-4 flex flex-col text-muted-foreground gap-1.5" aria-live="polite">
        <div className="flex justify-between">
          {selectedPackage ? (
            <p>Package: {selectedPackage.title}</p>
          ) : hasSets && pricingResult ? (
            <div className="flex-1">
              <p>Base booking ({pricingResult.breakdown.includedSetName})</p>
              {pricingResult.breakdown.additionalSets.map((s) => (
                <p key={s.id} className="text-sm text-muted-foreground">
                  + {s.name} ({additionalSetPricingType === "HOURLY" ? `${INR.format(s.price)}/hr` : INR.format(s.price)})
                </p>
              ))}
              {pricingResult.breakdown.packageTitle && (
                <p className="text-sm text-muted-foreground">
                  + Package: {pricingResult.breakdown.packageTitle}
                </p>
              )}
            </div>
          ) : (
            <p>
              Base booking fee {INR.format(price)} × {pluralize(safeHours, "hr")}
            </p>
          )}
          <p>{INR.format(clampRound(bookingFee))}</p>
        </div>
        {includedEquipmentLabel && (
          <div className="flex justify-between gap-3">
            <p>Included equipment: {includedEquipmentLabel}</p>
            <p>{INR.format(0)}</p>
          </div>
        )}
        <div className="flex justify-between">
          <p>Addons</p>
          <p>{INR.format(clampRound(addonsSum))}</p>
        </div>
        <div className="flex justify-between pb-3">
          <p>Platform fee</p>
          <p>{INR.format(clampRound(platformFee || 0))}</p>
        </div>
        <div className="flex justify-between pb-3 text-foreground">
          <p className="font-medium">GST ({GST_PERCENT}%)</p>
          <p className="font-medium">{INR.format(gstAmount)}</p>
        </div>
        <hr />
        <div className="flex justify-between pt-4 text-foreground">
          <p className="font-semibold">Total</p>
          <p className="font-semibold">{INR.format(finalTotal)}</p>
        </div>
      </div>

      <MobileActionBar className="md:hidden">
        <div className="flex h-20 items-center justify-between gap-4">
          {ready || isPaying ? (
            <div className="min-w-0">
              <p className="text-base font-semibold text-foreground">
                {INR.format(finalTotal)} <span className="text-sm font-normal text-muted-foreground">total</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {selectedDate?.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {localTimes.start} – {localTimes.end}
              </p>
            </div>
          ) : (
            <div className="min-w-0">
              <p className="text-base font-semibold text-foreground">
                {selectedPackage ? INR.format(Number(selectedPackage.offeredPrice || 0)) : INR.format(price)}{" "}
                <span className="text-sm font-normal text-muted-foreground">{selectedPackage ? "package" : "/ hour"}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">{instantBooking ? "Instant book" : "Request to book"}</p>
            </div>
          )}
          {ready || isPaying ? (
            <Button label="Reserve" onClick={handleReserve} loading={isPaying} rounded fit className={cn(MOBILE_BAR_BUTTON, "px-6 font-semibold")} />
          ) : (
            <Button
              label="Check availability"
              onClick={() => document.getElementById(`${sectionId}-date-label`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              disabled={disabled}
              rounded
              fit
              className={cn(MOBILE_BAR_BUTTON, "px-6 font-semibold")}
            />
          )}
        </div>
      </MobileActionBar>

      <PhoneModal
        isOpen={showPhoneModal}
        phoneInput={phoneInput}
        phoneError={phoneError}
        phoneSaving={phoneSaving}
        setPhoneInputAction={setPhoneInput}
        setPhoneErrorAction={setPhoneError}
        onCloseAction={() => setShowPhoneModal(false)}
        onSubmitAction={submitPhone}
      />

      <BookingSummaryModal
        isOpen={showSummaryModal}
        onCloseAction={() => setShowSummaryModal(false)}
        onConfirmAction={handleConfirmModal}
        finalTotal={finalTotal}
        bookingFee={bookingFee}
        addonsSum={addonsSum}
        platformFee={platformFee || 0}
        gstAmount={gstAmount}
        gstDetails={gstDetails}
        setGstDetailsAction={setGstDetails}
        contcaveNote={contcaveNote}
        maximumPax={maximumPax}
        isGuest={!isAuthenticated}
        accountName={currentUserName}
        businessInvoicesBlocked={businessInvoicesBlocked}
        onLoginAction={() => {
          setShowSummaryModal(false);
          uiStore.onOpen("login");
        }}
      />
    </section>
  );
}
