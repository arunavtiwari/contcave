import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { createAdminOfflineBookingAction, getAdminStudioForOfflineBookingAction } from "@/app/actions/adminBookingActions";
import {
  calculateEndTime,
  DEFAULT_HOURS,
  hourlyBookingPrice,
  offlineBookingDefaults,
  withoutUnusedPackage,
} from "@/components/admin/offline-booking/bookingValues";
import { resetOfflineStudioCache } from "@/components/admin/offline-booking/useOfflineStudios";
import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import type { AdminStudioOption, OfflineBookingCreationResult } from "@/lib/admin/offlineBooking";
import { computePayoutBreakdown, principalBreakdown } from "@/lib/payout/breakdown";
import { addGst } from "@/lib/pricing";
import { type CreateAdminOfflineBookingInput, createAdminOfflineBookingSchema } from "@/schemas/offlineBooking";

const VALIDATE = { shouldValidate: true };

export type OfflineBooking = ReturnType<typeof useOfflineBooking>;

export function useOfflineBooking() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedStudio, setSelectedStudio] = useState<AdminStudioOption | null>(null);
  const [selectedStudioId, setSelectedStudioId] = useState<string | null>(null);
  const [isLoadingStudio, setIsLoadingStudio] = useState(false);
  const [showCustomerGst, setShowCustomerGst] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<OfflineBookingCreationResult | null>(null);

  const form = useForm<CreateAdminOfflineBookingInput>({
    resolver: zodResolver(createAdminOfflineBookingSchema),
    defaultValues: offlineBookingDefaults(),
  });
  const { getValues, setValue, watch } = form;

  const selectedSetIds = watch("setIds");
  const watchPrice = watch("price");
  const watchCommission = watch("commissionPercent");
  const watchNonGstModel = watch("nonGstModel");
  const watchStudioPan = watch("studioPan");
  const watchHasNoPan = watch("studioHasNoPan");
  const watchCustomStudioPrice = watch("customStudioPrice");

  const payoutBreakdown = useMemo(() => {
    if (!selectedStudio || !Number.isFinite(watchPrice) || watchPrice <= 0) return null;
    if (selectedStudio.isV2 && !selectedStudio.gstin) {
      return principalBreakdown({ baseValue: watchPrice, collected: addGst(watchPrice).total, commissionBase: watchPrice, commissionPct: PLATFORM_COMMISSION_PERCENT / 100, propertyStateCode: selectedStudio.propertyStateCode, pan: selectedStudio.pan, fyGrossSoFar: selectedStudio.ownerFyGrossSoFar, fyUntaxedSoFar: selectedStudio.ownerFyUntaxedSoFar });
    }
    if (selectedStudio.isV2) {
      return computePayoutBreakdown({ baseValue: watchPrice, studioGstin: selectedStudio.gstin, propertyStateCode: selectedStudio.propertyStateCode, fyGrossSoFar: selectedStudio.ownerFyGrossSoFar, fyUntaxedSoFar: selectedStudio.ownerFyUntaxedSoFar });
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

  const suggestHourlyPrice = (studio: AdminStudioOption, setIds: string[], hours: number) =>
    setValue("price", hourlyBookingPrice(studio, setIds, hours), VALIDATE);

  const selectSets = (setIds: string[]) => {
    setValue("setIds", setIds, VALIDATE);
    if (selectedStudio && getValues("bookingType") === "HOURLY") {
      suggestHourlyPrice(selectedStudio, setIds, getValues("hoursBooked") || DEFAULT_HOURS);
    }
  };

  const applyPackage = (studio: AdminStudioOption, packageId: string) => {
    setValue("packageId", packageId, VALIDATE);
    const pkg = studio.packages.find((option) => option.id === packageId);
    if (!pkg) return;

    setValue("packageName", pkg.title, VALIDATE);
    setValue("hoursBooked", pkg.durationHours, VALIDATE);
    setValue("price", pkg.offeredPrice, VALIDATE);
    setValue("endTime", calculateEndTime(getValues("startTime"), pkg.durationHours), VALIDATE);
    if (pkg.eligibleSetIds && pkg.eligibleSetIds.length > 0) {
      setValue("setIds", pkg.eligibleSetIds, VALIDATE);
    }
  };

  const applyStudio = (studio: AdminStudioOption) => {
    setSelectedStudio(studio);
    setValue("listingId", studio.id, VALIDATE);
    setValue("studioName", studio.title, VALIDATE);
    setValue("studioEmail", studio.hostEmail, VALIDATE);
    setValue("studioAddress", studio.address, VALIDATE);
    setValue("studioGst", studio.gstin || "", VALIDATE);
    setValue("nonGstModel", "principal");
    setValue("studioPan", "");
    setValue("studioHasNoPan", false);
    setValue("customStudioPrice", null);
    setValue("packageId", "");
    setValue("packageName", "");

    const allSetIds = studio.hasSets ? studio.sets.map((set) => set.id) : [];
    setValue("setIds", allSetIds, VALIDATE);

    if (getValues("bookingType") === "PACKAGE" && studio.packages.length > 0) {
      applyPackage(studio, studio.packages[0].id);
    } else {
      suggestHourlyPrice(studio, allSetIds, getValues("hoursBooked") || DEFAULT_HOURS);
    }
  };

  const selectStudio = async (studioId: string) => {
    setSelectedStudioId(studioId);
    setSelectedStudio(null);
    setValue("listingId", "");
    setServerError(null);
    setIsLoadingStudio(true);

    const res = await getAdminStudioForOfflineBookingAction({ listingId: studioId }).catch(() => null);
    setIsLoadingStudio(false);

    if (!res?.success || !res.data) {
      toast.error(res?.error || "Couldn't load that studio");
      setSelectedStudioId(null);
      return;
    }
    applyStudio(res.data);
  };

  const selectPackage = (packageId: string) => {
    if (selectedStudio) applyPackage(selectedStudio, packageId);
  };

  const changeBookingType = (bookingType: CreateAdminOfflineBookingInput["bookingType"]) => {
    if (!selectedStudio) return;
    if (bookingType === "HOURLY") {
      suggestHourlyPrice(selectedStudio, selectedSetIds, getValues("hoursBooked") || DEFAULT_HOURS);
    } else if (selectedStudio.packages.length > 0) {
      applyPackage(selectedStudio, selectedStudio.packages[0].id);
    }
  };

  const changeStartTime = (startTime: string) => {
    setValue("startTime", startTime, VALIDATE);
    setValue("endTime", calculateEndTime(startTime, getValues("hoursBooked") || DEFAULT_HOURS), VALIDATE);
  };

  const changeHours = (hours: number) => {
    setValue("endTime", calculateEndTime(getValues("startTime"), hours), VALIDATE);
    if (selectedStudio && getValues("bookingType") === "HOURLY") {
      suggestHourlyPrice(selectedStudio, selectedSetIds, hours);
    }
  };

  const submit = form.handleSubmit((data) => {
    setServerError(null);

    startTransition(async () => {
      try {
        const res = await createAdminOfflineBookingAction(withoutUnusedPackage(data));

        if (!res.success || !res.data) {
          const message = res.error || "Failed to create booking";
          setServerError(message);
          toast.error(message);
          return;
        }

        toast.success(`Booking ${res.data.bookingId} created.`, { duration: 5000 });
        resetOfflineStudioCache();
        setCreated(res.data);
        router.refresh();
      } catch (err) {
        const message = err instanceof Error ? err.message : "An unexpected error occurred";
        setServerError(message);
        toast.error(message);
      }
    });
  });

  const startOver = () => {
    form.reset(offlineBookingDefaults());
    setCreated(null);
    setSelectedStudio(null);
    setSelectedStudioId(null);
    setShowCustomerGst(false);
    setServerError(null);
  };

  return {
    form,
    submit,
    startOver,
    isPending,
    serverError,
    created,
    selectedStudio,
    selectedStudioId,
    isLoadingStudio,
    selectedSetIds,
    showCustomerGst,
    setShowCustomerGst,
    payoutBreakdown,
    selectStudio,
    selectSets,
    selectPackage,
    changeBookingType,
    changeStartTime,
    changeHours,
  };
}
