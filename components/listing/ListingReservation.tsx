"use client";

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
import { type BookingCheckoutPayload, type SelectedAddon, startBookingCheckout } from "@/components/listing/bookingCheckout";
import BookingPriceSummary from "@/components/listing/BookingPriceSummary";
import BookingSummaryModal, { type GuestCheckoutDetails, type InvoiceRecipient, type ShootDetails } from "@/components/modals/BookingSummaryModal";
import PhoneModal from "@/components/modals/PhoneModal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import Pill from "@/components/ui/Pill";
import Skeleton from "@/components/ui/Skeleton";
import useUIStore from "@/hooks/useUIStore";
import {
  trackAddPaymentInfo,
  trackBeginCheckout,
  trackCheckoutStep,
  trackDateSelection,
  type TrackedStudio,
  trackTimeSelection,
} from "@/lib/analytics/tracking";
import { BOOKING_HORIZON_DAYS, minimumBookingMinutes } from "@/lib/booking/dayAvailability";
import { confirmsInstantly } from "@/lib/booking/instantBooking";
import { toCalendarYmd } from "@/lib/listing/calendarDate";
import { normalizePhone } from "@/lib/phone";
import { addGst } from "@/lib/pricing";
import { parseReservationTimeForDate } from "@/lib/reservation/time";
import { istToDateOnly } from "@/lib/scheduling";
import { cn, formatINR } from "@/lib/utils";
import { Package } from "@/types/package";
import {
  ReservationOperationalTimings,
  TimeHM,
  TimeLabel,
} from "@/types/scheduling";
import {
  AdditionalSetPricingType,
  SetPricingResult,
} from "@/types/set";

type GSTDetails = {
  companyName: string;
  gstin: string;
  billingAddress: string;
};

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
  selectedAddons?: SelectedAddon[];
  currentUserPhone?: string | null;
  currentUserName?: string | null;
  isAuthenticated: boolean;
  businessInvoicesBlocked?: boolean;
  minBookingHours?: number;

  selectedPackage?: Package | null;

  hasSets?: boolean;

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

const clampRound = (n: number) => Math.max(0, Math.round(n || 0));
const isValidDate = (d: unknown): d is Date =>
  d instanceof Date && !Number.isNaN(d.getTime());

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

  const [startLabel, endLabel] = selectedTime;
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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inflight.current?.abort();
    };
  }, []);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsPaying(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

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

  const setValidation = useMemo(() => {
    if (!hasSets) return { valid: true };
    return { valid: !setSelectionError, error: setSelectionError };
  }, [hasSets, setSelectionError]);

  const ready =
    !disabled &&
    !availabilityLoading &&
    Boolean(selectedDate && startLabel && endLabel) &&
    !slotError &&
    !isPaying &&
    setValidation.valid;

  const startAt = selectedDate && startLabel ? parseReservationTimeForDate(new Date(`${toCalendarYmd(selectedDate)}T00:00:00.000Z`), startLabel) : null;
  const instant = startAt ? confirmsInstantly(instantBooking, startAt) : instantBooking;

  const minBookingMinutes = useMemo(
    () => Math.max(
      minimumBookingMinutes(minBookingHours),
      selectedPackage ? Math.max(0, Number(selectedPackage.durationHours || 0)) * 60 : 0
    ),
    [minBookingHours, selectedPackage]
  );

  const bookingDateRange = useMemo(() => {
    const min = istToDateOnly(new Date());
    const max = new Date(min.getFullYear(), min.getMonth(), min.getDate() + BOOKING_HORIZON_DAYS);
    return { min, max };
  }, []);

  const handleTimeSelect = useCallback(
    (value: TimeLabel | null, field: "start" | "end") => {
      setErr(null);
      if (value && trackingStudio) trackTimeSelection(trackingStudio);
      setSelectTimeSlotsAction(field === "start" ? [value, null] : [startLabel, value]);
    },
    [setSelectTimeSlotsAction, startLabel, trackingStudio]
  );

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
      if (!selectedDate || !startLabel || !endLabel) throw new Error("Choose a date and time first.");

      const payload: BookingCheckoutPayload = {
        listingId,
        startDate: toCalendarYmd(selectedDate),
        startTime: startLabel,
        endTime: endLabel,
        totalPrice: finalTotal,
        selectedAddons,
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

      await startBookingCheckout(payload, controller.signal);
    },
    [
      listingId,
      selectedDate,
      startLabel,
      endLabel,
      finalTotal,
      selectedAddons,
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
        bookingType: instant ? "instant" : "approval",
      });
    }
    if (isAuthenticated && !ensurePhone()) {
      if (trackingStudio) trackCheckoutStep({ step: "personal_details", studio: trackingStudio });
      return;
    }
    if (trackingStudio) trackCheckoutStep({ step: "review_booking", studio: trackingStudio });

    setShowSummaryModal(true);
  }, [ready, isAuthenticated, ensurePhone, trackingStudio, computedTotal, gstAmount, instant]);

  const handleConfirmModal = useCallback((billingDetailId: string | null, shootDetails: ShootDetails, recipient: InvoiceRecipient, guest?: GuestCheckoutDetails) => {
    setShowSummaryModal(false);
    setIsPaying(true);
    if (trackingStudio) {
      trackAddPaymentInfo({
        studio: trackingStudio,
        value: computedTotal,
        tax: gstAmount,
        bookingType: instant ? "instant" : "approval",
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
  }, [startPayment, trackingStudio, computedTotal, gstAmount, instant]);

  return (
    <section className="bg-background rounded-xl border border-border/10 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 p-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="whitespace-nowrap text-2xl font-semibold" id={`${sectionId}-title`}>
            {selectedPackage ? formatINR(Number(selectedPackage.offeredPrice || 0)) : formatINR(price)}
            <span className="ml-1 text-base font-normal text-muted-foreground">
              {selectedPackage ? "package" : "/ hour"}
            </span>
          </p>
          {extraHourPrice > 0 && (
            <p className="text-xs text-muted-foreground">Extra hours {formatINR(extraHourPrice)} / hour</p>
          )}
        </div>

        <Pill
          label={instant ? "Instant book" : "Request to book"}
          variant={instant ? "success" : "warning"}
          icon={instant ? FaBolt : undefined}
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
              setErr(null);
            } else {
              setSelectDateAction(null);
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
        selectedStart={startLabel}
        selectedEnd={endLabel}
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
      <BookingPriceSummary
        price={price}
        hours={safeHours}
        packageTitle={selectedPackage?.title ?? null}
        setPricing={hasSets ? pricingResult : null}
        additionalSetPricingType={additionalSetPricingType}
        includedEquipmentLabel={includedEquipmentLabel}
        bookingFee={clampRound(bookingFee)}
        addonsSum={clampRound(addonsSum)}
        platformFee={clampRound(platformFee)}
        gstAmount={gstAmount}
        finalTotal={finalTotal}
      />

      <MobileActionBar className="md:hidden">
        <div className="flex h-20 items-center justify-between gap-4">
          {ready || isPaying ? (
            <div className="min-w-0">
              <p className="text-base font-semibold text-foreground">
                {formatINR(finalTotal)} <span className="text-sm font-normal text-muted-foreground">total</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {selectedDate?.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {startLabel} – {endLabel}
              </p>
            </div>
          ) : (
            <div className="min-w-0">
              <p className="text-base font-semibold text-foreground">
                {selectedPackage ? formatINR(Number(selectedPackage.offeredPrice || 0)) : formatINR(price)}{" "}
                <span className="text-sm font-normal text-muted-foreground">{selectedPackage ? "package" : "/ hour"}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">{instant ? "Instant book" : "Request to book"}</p>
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
        approval={instant ? null : instantBooking ? "SHORT_NOTICE" : "ALWAYS"}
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
