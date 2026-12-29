"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { usePathname, useRouter } from "next/navigation";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FieldPath, Resolver, SubmitHandler, useForm } from "react-hook-form";

import { createListingAction } from "@/app/actions/listingActions";
import AccessEditor from "@/components/inputs/AccessEditor";
import EquipmentEditor from "@/components/inputs/EquipmentEditor";
import { ListingDetails } from "@/components/inputs/OtherListingDetails";
import { SetEditorItem } from "@/components/inputs/SetsEditor";
import { VerificationPayload } from "@/components/inputs/SpaceVerification";
import { SignatureMeta, TermsRef } from "@/components/inputs/TermsAndConditions";
import Modal from "@/components/modals/Modal";
import Heading from "@/components/ui/Heading";
import LoadingOverlay from "@/components/ui/LoadingOverlay";
import Spinner from "@/components/ui/Spinner";
import { toast } from "@/components/ui/Toast";
import { OPENING_HOURS_MAX_END, OPENING_HOURS_MIN_START, TIME_SLOTS } from "@/constants/timeSlots";
import useUIStore from "@/hooks/useUIStore";
import { trackListingSubmitted } from "@/lib/analytics/tracking";
import type { EquipmentItem } from "@/lib/listing/equipment";
import { listingLocationIssues, listingLocationValue } from "@/lib/listing/location";
import { mapMediaRefs, mediaRefsOf, type PendingUpload, pendingUploads, uploadListingMedia } from "@/lib/listing/mediaUpload";
import { discardUploadedMedia } from "@/lib/storage/discard";
import {
  listingSchema,
  LocationSchema,
} from "@/schemas/listing";
import { Addon } from "@/types/addon";
import type { SafeAmenity } from "@/types/amenity";
import { Package } from "@/types/package";
import type { DayKey } from "@/types/scheduling";
import type { SafeUser } from "@/types/user";

import AddonsStep from "./AddonsStep";
import AmenitiesStep from "./AmenitiesStep";
import CategoryStep from "./CategoryStep";
import CustomTermsStep from "./CustomTermsStep";
import DescriptionStep from "./DescriptionStep";
import DraftNotice from "./DraftNotice";
import { isBlankForm } from "./draftValues";
import FailedUploads from "./FailedUploads";
import ImagesStep from "./ImagesStep";
import { buildListingPayload, rentFormDefaults, type RentModalFormValues, toStoredVerificationPayload, uploadVerificationDocuments } from "./listingPayload";
import ListingTypeStep from "./ListingTypeStep";
import LocationStep from "./LocationStep";
import OtherDetailsStep from "./OtherDetailsStep";
import PackagesStep from "./PackagesStep";
import RentSuccessModal from "./RentSuccessModal";
import SetsStep from "./SetsStep";
import { getActiveSteps, resumeStep, STEP_KEYS, STEPS } from "./steps";
import TermsStep from "./TermsStep";
import useListingDraft, { type RestoredDraft } from "./useListingDraft";
import useMediaUploads from "./useMediaUploads";
import VerificationStep from "./VerificationStep";
import VideoStep from "./VideoStep";

const LIST_SPACE_TITLE = "List your space";

const draftNoticeFor = ({ hasLostMedia = false, needsDocuments = false } = {}) =>
  [
    "Continuing your saved draft.",
    hasLostMedia && "Some photos or videos couldn't be kept, please add them again.",
    needsDocuments && "Please add your documents and signature again.",
  ].filter(Boolean).join(" ");

type StepDefinition = {
  id: STEPS;
  modalTitle: string;
  actionLabel: string;
  validate?: () => Promise<boolean>;
  render: () => React.ReactNode;
};

interface RentModalProps {
  currentUser?: SafeUser | null;
  predefinedAmenities?: SafeAmenity[];
  predefinedAddons?: Addon[];
}

export default function RentWizard({
  currentUser,
  predefinedAmenities = [],
  predefinedAddons = [],
}: RentModalProps) {
  const uiStore = useUIStore();
  const router = useRouter();
  const pathname = usePathname();
  const needsVerification = !!currentUser && currentUser.role !== "ADMIN" && !currentUser.is_verified;

  const canCurate = currentUser?.role === "ADMIN";

  const firstStep = canCurate ? STEPS.LISTING_TYPE : STEPS.CATEGORY;

  const [step, setStep] = useState(firstStep);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [createdCurated, setCreatedCurated] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");

  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [step]);

  const termsRef = useRef<TermsRef>(null);

  const {
    register,
    setValue,
    watch,
    handleSubmit,
    formState: { errors },
    reset,
    trigger,
    getFieldState,
    getValues,
  } = useForm<RentModalFormValues>({
    resolver: zodResolver(listingSchema) as unknown as Resolver<RentModalFormValues>,
    mode: "onTouched",
    shouldUnregister: false,
    defaultValues: rentFormDefaults(),
  });
  const listingType = watch("listingType") as "STANDARD" | "CURATED";
  const isCurated = listingType === "CURATED";
  const actualLocation = watch("actualLocation") as LocationSchema | null;
  const locationValue = watch("locationValue");
  const imageSrc = watch("imageSrc");
  const videoSrc = watch("videoSrc");
  const selectedAmenityIds = watch("amenities") as string[] | undefined;
  const selectedAddons = watch("addons") as Addon[] | undefined;
  const carpetArea = watch("carpetArea");
  const operationalDays = watch("operationalDays");
  const operationalHours = watch("operationalHours");
  const minimumBookingHours = watch("minimumBookingHours");
  const maximumPax = watch("maximumPax");
  const instantBooking = watch("instantBooking");
  const type = watch("type");
  const venueTypes = watch("venueTypes");
  const aesthetics = watch("aesthetics");
  const setFeatures = watch("setFeatures");
  const hasSets = watch("hasSets");
  const sets = watch("sets") as SetEditorItem[] | undefined;
  const setsHaveSamePrice = watch("setsHaveSamePrice");
  const unifiedSetPrice = watch("unifiedSetPrice");
  const additionalSetPricingType = watch("additionalSetPricingType");
  const packages = watch("packages") as Package[] | undefined;
  const verifications = watch("verifications") as VerificationPayload | null | undefined;
  const terms = watch("terms");
  const signature = watch("agreementSignature");
  const otherAmenities = watch("otherAmenities");
  const equipmentPolicy = watch("equipmentPolicy") ?? null;
  const watchedPrice = watch("price");
  useEffect(() => {
    if (getFieldState("extraHourPrice").isDirty) return;
    const price = Number(watchedPrice);
    if (price > 0) setValue("extraHourPrice", price, { shouldValidate: false });
  }, [watchedPrice, getFieldState, setValue]);
  const equipmentItems = watch("equipment");
  const accessDetails = watch("access") ?? null;
  const customTerms = watch("customTerms");
  const listingDetails = useMemo<ListingDetails>(() => ({
    carpetArea: carpetArea || 0,
    operationalDays: operationalDays || { start: "Mon", end: "Sun" },
    operationalHours: operationalHours || { start: "9:00 AM", end: "9:00 PM" },
    minimumBookingHours: minimumBookingHours || 0,
    maximumPax: maximumPax || 0,
    instantBooking: Boolean(instantBooking),
    type: Array.isArray(type) ? type : [],
    venueTypes: Array.isArray(venueTypes) ? venueTypes : [],
    aesthetics: Array.isArray(aesthetics) ? aesthetics : [],
    setFeatures: Array.isArray(setFeatures) ? setFeatures : [],
    hasSets: Boolean(hasSets),
  }), [carpetArea, operationalDays, operationalHours, minimumBookingHours, maximumPax, instantBooking, type, venueTypes, aesthetics, setFeatures, hasSets]);

  const [prevCanCurate, setPrevCanCurate] = useState(canCurate);
  if (prevCanCurate !== canCurate) {
    setPrevCanCurate(canCurate);
    if (!canCurate) {
      setValue("listingType", "STANDARD");
    }
    setStep(firstStep);
  }

  const restoreDraft = useCallback(({ values, step: savedStep, hasLostMedia }: RestoredDraft) => {
    const followsPrice = Number(values.extraHourPrice) === Number(values.price);
    reset({ ...values, extraHourPrice: followsPrice ? null : values.extraHourPrice }, { keepDefaultValues: true });

    const steps = getActiveSteps(Boolean(values.hasSets), values.listingType, canCurate);
    setStep(resumeStep(steps, savedStep, values.imageSrc.length > 0));
    setDraftNotice(draftNoticeFor({ hasLostMedia, needsDocuments: savedStep === STEP_KEYS[STEPS.VERIFICATION] || savedStep === STEP_KEYS[STEPS.TERMS] }));
  }, [reset, canCurate]);

  const { isReady, listingId, addUpload, saveNow, forgetDraft, deleteDraft } = useListingDraft({
    userId: currentUser?.id,
    step,
    watch,
    getValues,
    onRestore: restoreDraft,
  });

  const replaceMedia = useCallback((map: (ref: string) => string | null) => {
    const media = mapMediaRefs(getValues(), map);
    for (const field of ["imageSrc", "videoSrc", "sets", "addons"] as const) {
      setValue(field, media[field], { shouldDirty: true });
    }
  }, [getValues, setValue]);

  const handleUploaded = useCallback((source: string, url: string) => {
    if (!mediaRefsOf(getValues()).includes(source)) {
      void discardUploadedMedia([url]);
      return false;
    }
    addUpload(url);
    replaceMedia((ref) => (ref === source ? url : ref));
    return true;
  }, [addUpload, getValues, replaceMedia]);

  const { failed, uploading, uploadNew, uploadAll, retry } = useMediaUploads(handleUploaded);

  useEffect(() => {
    if (isReady) uploadNew(pendingUploads(listingId, { imageSrc, videoSrc, sets, addons: selectedAddons }));
  }, [isReady, listingId, imageSrc, videoSrc, sets, selectedAddons, uploadNew]);

  const formMedia = new Set(mediaRefsOf({ imageSrc, videoSrc, sets, addons: selectedAddons }));
  const failedInForm = failed.filter(({ source }) => formMedia.has(source));

  const removeFailedUpload = ({ source }: PendingUpload) => replaceMedia((ref) => (ref === source ? null : ref));

  const [categoryError, setCategoryError] = useState<string>("");
  const [cityError, setCityError] = useState<string>("");
  const [addressError, setAddressError] = useState<string>("");
  const [addressResolving, setAddressResolving] = useState(false);
  const [imageError, setImageError] = useState<string>("");
  const [setsError, setSetsError] = useState<string>("");
  const [verificationError, setVerificationError] = useState<string>("");

  useEffect(() => {
    if (actualLocation?.value) {
      setValue("locationValue", actualLocation.value, { shouldValidate: true });
    }
  }, [actualLocation, setValue]);

  const setCustomValue = useCallback(
    (id: string, value: unknown) => {
      setValue(id as FieldPath<RentModalFormValues>, value as never, { shouldValidate: true, shouldDirty: true });
    },
    [setValue]
  );

  const activeSteps = useMemo(
    () => getActiveSteps(Boolean(hasSets), listingType, canCurate),
    [hasSets, listingType, canCurate]
  );

  const currentStepIndex = activeSteps.indexOf(step);

  const goToNextStep = useCallback(() => {
    setDraftNotice("");
    const nextStep = activeSteps[currentStepIndex + 1];
    if (nextStep !== undefined) {
      setStep(nextStep);
    }
  }, [activeSteps, currentStepIndex]);

  const goToPreviousStep = useCallback(() => {
    setDraftNotice("");
    const previousStep = activeSteps[currentStepIndex - 1];
    if (previousStep !== undefined) {
      setStep(previousStep);
    }
  }, [activeSteps, currentStepIndex]);

  const onBack = () => {
    goToPreviousStep();
  };

  const resetStepErrors = useCallback(() => {
    setCategoryError("");
    setCityError("");
    setAddressError("");
    setImageError("");
    setSetsError("");
    setVerificationError("");
  }, []);

  const validateCategoryStep = useCallback(async () => {
    const currentVenueTypes = Array.isArray(venueTypes) ? venueTypes : [];
    if (currentVenueTypes.length === 0) {
      setCategoryError("Please select at least one space type");
      return false;
    }
    return true;
  }, [venueTypes]);

  const validateLocationStep = useCallback(async () => {
    const issues = listingLocationIssues(actualLocation);
    if (issues.city || issues.address) {
      setCityError(issues.city ?? "");
      setAddressError(issues.address ?? "");
      return false;
    }
    const valid = await trigger("actualLocation");
    if (!valid) setAddressError(getFieldState("actualLocation").error?.message || "Please pick your address from the suggestions");
    return valid;
  }, [actualLocation, trigger, getFieldState]);

  const validateImagesStep = useCallback(async () => {
    const totalImages = (imageSrc || []).length;

    if (totalImages === 0) {
      setImageError("Please upload at least one image");
      return false;
    }
    if (totalImages > 30) {
      setImageError("Maximum 30 images allowed");
      return false;
    }

    return trigger("imageSrc");
  }, [imageSrc, trigger]);

  const validateDescriptionStep = useCallback(async () => {
    const fieldsToValidate: (keyof RentModalFormValues)[] = ["title", "description"];
    if (!isCurated) fieldsToValidate.push("price", "extraHourPrice");
    const isValid = await trigger(fieldsToValidate);
    if (!isValid) return false;
    if (!isCurated) {
      const currentPrice = Number(watch("price"));
      if (currentPrice <= 0) {
        toast.error("Price must be greater than 0");
        return false;
      }
      if (!(Number(watch("extraHourPrice")) >= 1)) {
        toast.error("Please enter the extra hour rate");
        return false;
      }
    }
    return true;
  }, [trigger, watch, isCurated]);

  const validateAddonsStep = useCallback(async () => {
    if ((selectedAddons?.length ?? 0) > 0) {
      const invalidAddon = selectedAddons?.find(
        (a) => !Number.isFinite(Number(a.price)) || Number(a.price) < 0 || !a.qty || a.qty <= 0
      );
      if (invalidAddon) {
        toast.error(`Please provide a non-negative price and positive quantity for ${invalidAddon.name}`);
        return false;
      }
    }
    return true;
  }, [selectedAddons]);

  const validateAmenitiesStep = useCallback(async () => {
    return trigger(["amenities", "otherAmenities"]);
  }, [trigger]);

  const validateOtherDetailsStep = useCallback(async () => {
    if (!isCurated) {
      if (!listingDetails.carpetArea || listingDetails.carpetArea <= 0) {
        toast.error("Please enter carpet area");
        return false;
      }
      if (!listingDetails.minimumBookingHours || listingDetails.minimumBookingHours <= 0) {
        toast.error("Please enter minimum booking hours");
        return false;
      }
      if (!listingDetails.maximumPax || listingDetails.maximumPax <= 0) {
        toast.error("Please enter maximum pax");
        return false;
      }
      if (!listingDetails.type || listingDetails.type.length === 0) {
        toast.error("Please select at least one space type");
        return false;
      }
      const start = listingDetails.operationalHours?.start?.trim() || "";
      const end = listingDetails.operationalHours?.end?.trim() || "";
      if (!start || !end) {
        toast.error("Please select opening hours");
        return false;
      }
      const startIdx = TIME_SLOTS.indexOf(start);
      const endIdx = TIME_SLOTS.lastIndexOf(end);
      if (startIdx === -1 || endIdx === -1) {
        toast.error(`Opening hours must be between ${OPENING_HOURS_MIN_START} and ${OPENING_HOURS_MAX_END}`);
        return false;
      }
      if (endIdx < startIdx) {
        toast.error("End time cannot be earlier than start time");
        return false;
      }
    }
    await trigger(["hasSets", "carpetArea", "minimumBookingHours", "maximumPax", "type", "operationalDays", "operationalHours"]);
    return true;
  }, [listingDetails, isCurated, trigger]);

  const validateSetsStep = useCallback(async () => {
    if (hasSets) {
      if ((sets?.length ?? 0) > 1 && !additionalSetPricingType) {
        setSetsError("Please select a pricing type for additional sets");
        return false;
      }

      if ((sets?.length ?? 0) < 1) {
        setSetsError("Please add at least one set");
        return false;
      }

      for (let i = 0; i < (sets?.length ?? 0); i++) {
        if (!sets?.[i].name || sets[i].name.trim().length === 0) {
          setSetsError(`Please enter a name for Set ${i + 1}`);
          return false;
        }
        if ((sets?.[i].price ?? 0) <= 0) {
          setSetsError(`Please enter a valid price for Set ${i + 1}`);
          return false;
        }
      }

      if (setsHaveSamePrice && (unifiedSetPrice ?? 0) <= 0) {
        setSetsError("Please enter a valid unified price for all sets");
        return false;
      }
    }
    return trigger(["sets", "hasSets", "setsHaveSamePrice", "unifiedSetPrice", "additionalSetPricingType"]);
  }, [additionalSetPricingType, hasSets, sets, setsHaveSamePrice, unifiedSetPrice, trigger]);

  const validateVerificationStep = useCallback(async () => {
    const hasDocs = verifications?.documents && verifications.documents.length > 0;
    if (!hasDocs) {
      setVerificationError("Please upload verification documents");
      return false;
    }
    return trigger(["verifications"]);
  }, [verifications, trigger]);

  const handleTermsAndConditions = useCallback((accept: boolean) => {
    setValue("terms", accept, { shouldDirty: true, shouldValidate: true });
  }, [setValue]);

  const handleSignature = useCallback((sig: SignatureMeta) => {
    setValue("agreementSignature", {
      url: sig.url,
      thumbnail: sig.thumbnail
    } as RentModalFormValues["agreementSignature"], { shouldDirty: true });
  }, [setValue]);

  const handleVerificationChange = useCallback((v: VerificationPayload) => {
    setValue("verifications", v, { shouldDirty: true, shouldValidate: true });
    setVerificationError("");
  }, [setValue]);

  const handleDetailsChange = useCallback((details: ListingDetails) => {
    setValue("carpetArea", details.carpetArea, { shouldDirty: true, shouldValidate: true });
    setValue("minimumBookingHours", details.minimumBookingHours, { shouldDirty: true, shouldValidate: true });
    setValue("maximumPax", details.maximumPax, { shouldDirty: true, shouldValidate: true });
    setValue("instantBooking", details.instantBooking, { shouldDirty: true });
    setValue("type", details.type, { shouldDirty: true, shouldValidate: true });
    setValue("venueTypes", details.venueTypes, { shouldDirty: true, shouldValidate: true });
    setValue("aesthetics", details.aesthetics, { shouldDirty: true, shouldValidate: true });
    setValue("setFeatures", details.setFeatures, { shouldDirty: true, shouldValidate: true });
    setValue("hasSets", details.hasSets, { shouldDirty: true });
    setValue("operationalDays", {
      start: (details.operationalDays.start || "Mon") as DayKey,
      end: (details.operationalDays.end || "Sun") as DayKey
    }, { shouldDirty: true, shouldValidate: true });

    if (!details.hasSets) {
      setValue("sets", [], { shouldDirty: true, shouldValidate: true });
      setValue("setsHaveSamePrice", false, { shouldDirty: true });
      setValue("unifiedSetPrice", null, { shouldDirty: true });
      setValue("additionalSetPricingType", null, { shouldDirty: true });
    }

    if (details.operationalHours?.start && details.operationalHours?.end) {
      setValue("operationalHours", {
        start: details.operationalHours.start,
        end: details.operationalHours.end
      }, { shouldDirty: true, shouldValidate: true });
    }
  }, [setValue]);

  const handleAmenitiesChange = useCallback((v: { predefined: { [key: string]: boolean }; custom: string[] }) => {
    const nextAmenities = Object.keys(v.predefined || {}).filter((k) => Boolean(v.predefined[k]));
    const nextCustomAmenities = Array.isArray(v.custom) ? v.custom : [];

    setValue("amenities", nextAmenities, { shouldDirty: true, shouldValidate: true });
    setValue("otherAmenities", nextCustomAmenities, { shouldDirty: true, shouldValidate: true });
  }, [setValue]);

  const handleAddonChange = useCallback((v: Addon[]) => {
    setValue("addons", v, { shouldDirty: true });
  }, [setValue]);

  const packagesError = errors.packages?.message;

  const validatePackagesStep = useCallback(async () => {
    return trigger("packages");
  }, [trigger]);

  const equipmentErrors = errors.equipment as unknown as Array<{ name?: { message?: string }; price?: { message?: string } } | undefined> | undefined;
  const equipmentError = Array.isArray(equipmentErrors)
    ? equipmentErrors.map((item) => item?.name?.message || item?.price?.message).find(Boolean)
    : (errors.equipment as { message?: string } | undefined)?.message;

  const validateEquipmentStep = useCallback(async () => {
    return trigger(["equipmentPolicy", "equipment"]);
  }, [trigger]);

  const validateAccessStep = useCallback(async () => {
    return trigger("access");
  }, [trigger]);

  const validateCustomTermsStep = useCallback(async () => {
    return trigger("customTerms");
  }, [trigger]);

  const stepDefinitions = useMemo<Record<STEPS, StepDefinition>>(
    () => ({
      [STEPS.LISTING_TYPE]: {
        id: STEPS.LISTING_TYPE,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        render: () => (
          <ListingTypeStep listingType={listingType} setCustomValue={setCustomValue} />
        ),
      },
      [STEPS.CATEGORY]: {
        id: STEPS.CATEGORY,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateCategoryStep,
        render: () => (
          <CategoryStep
            venueTypes={Array.isArray(venueTypes) ? venueTypes : []}
            setCustomValue={setCustomValue}
            categoryError={categoryError}
            setCategoryError={setCategoryError}
          />
        ),
      },
      [STEPS.LOCATION]: {
        id: STEPS.LOCATION,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateLocationStep,
        render: () => (
          <LocationStep
            actualLocation={actualLocation}
            locationValue={locationValue}
            setCustomValue={setCustomValue}
            cityError={cityError}
            setCityError={setCityError}
            addressError={addressError}
            setAddressError={setAddressError}
            isLoading={isSubmitting}
            setAddressResolving={setAddressResolving}
          />
        ),
      },
      [STEPS.IMAGES]: {
        id: STEPS.IMAGES,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateImagesStep,
        render: () => (
          <ImagesStep
            imageSrc={imageSrc}
            setCustomValue={setCustomValue}
            imageError={imageError}
            setImageError={setImageError}
          />
        ),
      },
      [STEPS.VIDEO]: {
        id: STEPS.VIDEO,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        render: () => <VideoStep videoSrc={videoSrc ?? null} setCustomValue={setCustomValue} />,
      },
      [STEPS.DESCRIPTION]: {
        id: STEPS.DESCRIPTION,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateDescriptionStep,
        render: () => (
          <DescriptionStep
            register={register}
            errors={errors}
            isLoading={isSubmitting}
            watch={watch}
            setValue={setValue as never}
            listingType={listingType}
          />
        ),
      },
      [STEPS.AMENITIES]: {
        id: STEPS.AMENITIES,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateAmenitiesStep,
        render: () => (
          <AmenitiesStep
            amenities={selectedAmenityIds || []}
            amenitiesData={predefinedAmenities}
            otherAmenities={otherAmenities || []}
            handleAmenitiesChange={handleAmenitiesChange}
          />
        ),
      },
      [STEPS.ADDONS]: {
        id: STEPS.ADDONS,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateAddonsStep,
        render: () => (
          <AddonsStep
            selectedAddons={selectedAddons || []}
            addonsData={predefinedAddons}
            handleAddonChange={handleAddonChange}
            setValue={setValue as never}
          />
        ),
      },
      [STEPS.EQUIPMENT]: {
        id: STEPS.EQUIPMENT,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateEquipmentStep,
        render: () => (
          <div className="flex flex-col gap-4">
            <Heading
              title="Equipment"
              subtitle="Tell guests what gear comes with a booking, what they can add for a price, and what's available on request"
              variant="h5"
            />
            <EquipmentEditor
              value={{ policy: equipmentPolicy, items: equipmentItems ?? [] }}
              onChange={({ policy, items }) => {
                setValue("equipmentPolicy", policy, { shouldDirty: true });
                setValue("equipment", items as RentModalFormValues["equipment"], { shouldDirty: true, shouldValidate: Boolean(errors.equipment) });
              }}
              error={equipmentError}
            />
          </div>
        ),
      },
      [STEPS.ACCESS]: {
        id: STEPS.ACCESS,
        modalTitle: isCurated ? "List curated space" : LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateAccessStep,
        render: () => (
          <div className="flex flex-col gap-4">
            <Heading
              title="Access and load-in"
              subtitle="Help crews plan how they'll bring gear in. Skip anything you're not sure about"
              variant="h5"
            />
            <AccessEditor
              value={accessDetails}
              onChange={(access) => setValue("access", access as RentModalFormValues["access"], { shouldDirty: true, shouldValidate: Boolean(errors.access) })}
            />
          </div>
        ),
      },
      [STEPS.OTHERDETAILS]: {
        id: STEPS.OTHERDETAILS,
        modalTitle: isCurated ? "List curated space" : LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateOtherDetailsStep,
        render: () => (
          <OtherDetailsStep
            listingDetails={listingDetails}
            handleDetailsChange={handleDetailsChange}
            listingType={listingType}
          />
        ),
      },
      [STEPS.CUSTOMTERMS]: {
        id: STEPS.CUSTOMTERMS,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateCustomTermsStep,
        render: () => (
          <CustomTermsStep customTerms={customTerms || ""} setValue={setValue as never} />
        ),
      },
      [STEPS.SETS]: {
        id: STEPS.SETS,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateSetsStep,
        render: () => (
          <SetsStep
            hasSets={hasSets}
            sets={sets as SetEditorItem[]}
            additionalSetPricingType={additionalSetPricingType ?? null}
            setsHaveSamePrice={Boolean(setsHaveSamePrice)}
            unifiedSetPrice={unifiedSetPrice ?? null}
            setsError={setsError}
            setCustomValue={setCustomValue}
            setSetsError={setSetsError}
          />
        ),
      },
      [STEPS.PACKAGES]: {
        id: STEPS.PACKAGES,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validatePackagesStep,
        render: () => (
          <PackagesStep
            packages={packages || []}
            hasSets={hasSets}
            sets={sets as SetEditorItem[]}
            setValue={setValue as never}
            error={packagesError}
            equipmentItems={(equipmentItems ?? []) as EquipmentItem[]}
            equipmentPolicy={equipmentPolicy}
          />
        ),
      },
      [STEPS.VERIFICATION]: {
        id: STEPS.VERIFICATION,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Next",
        validate: validateVerificationStep,
        render: () => (
          <VerificationStep
            verifications={verifications || { documents: [] } as VerificationPayload}
            verificationError={verificationError}
            handleVerificationChange={handleVerificationChange}
          />
        ),
      },
      [STEPS.TERMS]: {
        id: STEPS.TERMS,
        modalTitle: LIST_SPACE_TITLE,
        actionLabel: "Create listing",
        render: () => (
          <TermsStep
            terms={Boolean(terms)}
            agreementSignature={signature ?? null}
            termsRef={termsRef}
            handleTermsAndConditions={handleTermsAndConditions}
            handleSignature={handleSignature}
          />
        ),
      },
    }),
    [
      accessDetails,
      equipmentError,
      equipmentItems,
      equipmentPolicy,
      validateAccessStep,
      validateEquipmentStep,
      actualLocation,
      additionalSetPricingType,
      addressError,
      categoryError,
      cityError,
      customTerms,
      errors,
      handleAddonChange,
      handleAmenitiesChange,
      handleDetailsChange,
      handleSignature,
      handleTermsAndConditions,
      handleVerificationChange,
      hasSets,
      imageError,
      imageSrc,
      isSubmitting,
      listingDetails,
      listingType,
      packages,
      packagesError,
      register,
      setCustomValue,
      otherAmenities,
      predefinedAddons,
      predefinedAmenities,
      selectedAddons,
      selectedAmenityIds,
      sets,
      setsError,
      setsHaveSamePrice,
      setSetsError,
      setValue,
      signature,
      terms,
      locationValue,
      unifiedSetPrice,
      validateAddonsStep,
      validateAmenitiesStep,
      validateCategoryStep,
      validateCustomTermsStep,
      validateDescriptionStep,
      validateImagesStep,
      validateLocationStep,
      validateOtherDetailsStep,
      validatePackagesStep,
      validateSetsStep,
      validateVerificationStep,
      venueTypes,
      verificationError,
      verifications,
      videoSrc,
      watch,
      isCurated,
    ]
  );

  const currentStepDefinition = stepDefinitions[step] || stepDefinitions[STEPS.CATEGORY];

  const onNext = async () => {
    resetStepErrors();

    if (currentStepDefinition.validate) {
      const isValid = await currentStepDefinition.validate();
      if (!isValid) {
        return;
      }
    }

    goToNextStep();
  };

  const refreshProperties = () => {
    if (pathname === "/dashboard/properties") router.refresh();
  };

  const resetForm = () => {
    resetStepErrors();
    setDraftNotice("");
    reset(rentFormDefaults());
    setStep(firstStep);
  };

  const startOver = async () => {
    if (!(await deleteDraft())) return;
    resetForm();
    refreshProperties();
  };

  const closeForm = async () => {
    uiStore.onClose("rent");
    if (!isReady || isBlankForm(getValues())) return;
    setDraftNotice(draftNoticeFor());
    await saveNow();
    refreshProperties();
  };

  const onSubmit: SubmitHandler<RentModalFormValues> = async (data) => {
    const isListingCurated = data.listingType === "CURATED";
    if (!isListingCurated) {
      if (!data.terms) {
        return toast.error("Please accept the terms and conditions");
      }
      if (!data.agreementSignature) {
        return toast.error("Please provide your signature to continue");
      }
    }

    const locationValue = listingLocationValue(data.actualLocation);
    const locationIssues = listingLocationIssues(data.actualLocation);
    const locationIssue = locationIssues.city ?? locationIssues.address;
    if (locationIssue) {
      return toast.error(locationIssue);
    }

    setIsSubmitting(true);

    const privateRefs: string[] = [];

    try {
      const media = {
        imageSrc: data.imageSrc,
        videoSrc: data.videoSrc,
        sets: data.hasSets ? data.sets : [],
        addons: data.addons,
      };
      const storedUrl = await uploadAll(pendingUploads(listingId, media));
      if (!storedUrl) {
        bodyRef.current?.scrollTo({ top: 0 });
        return;
      }

      const mediaResults = await uploadListingMedia(listingId, mapMediaRefs(media, storedUrl));

      if (mediaResults.imageSrc.length === 0) {
        throw new Error("Please upload at least one image");
      }

      const storedVerifications = toStoredVerificationPayload(data.verifications);
      const uploadedVerificationDocs = await uploadVerificationDocuments(
        listingId,
        data.verifications,
        (refs) => privateRefs.push(...refs)
      );

      const finalVerifications: Record<string, unknown> = {
        ...(storedVerifications || {}),
        documents: uploadedVerificationDocs.length > 0 ? uploadedVerificationDocs : storedVerifications?.documents || [],
      };
      if (data.agreementSignature && data.terms) {
        if (!termsRef.current) throw new Error("Signed agreement generator is unavailable");
        const meta = await termsRef.current.generateAndUploadPdf(listingId);
        privateRefs.push(meta.storageRef);
        finalVerifications.agreementPdf = meta;
      }

      const createdListing = await createListingAction(
        buildListingPayload(data, { listingId, locationValue, mediaResults, verifications: finalVerifications })
      );
      if (!createdListing.success) {
        throw new Error(createdListing.error || "Listing creation failed");
      }

      const createdListingId = createdListing?.data?.id;

      if (!createdListingId || createdListingId !== listingId) {
        throw new Error("Listing creation failed: No listing ID returned");
      }

      if (!isCurated) trackListingSubmitted({ listingId: createdListingId });
      uiStore.onClose("rent");
      setCreatedCurated(isCurated);
      setShowSuccessModal(true);
      forgetDraft();
      resetForm();
      refreshProperties();
      toast.success(isCurated ? "Curated space created successfully!" : "Listing created successfully!");
    } catch (error: unknown) {
      await discardUploadedMedia(privateRefs);
      const errorMessage = error instanceof Error ? error.message : "Something went wrong while creating the listing.";
      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isLastStep = currentStepIndex === activeSteps.length - 1;
  const actionLabel = isLastStep
    ? (isCurated ? "Publish curated space" : "Create listing")
    : currentStepDefinition.actionLabel;

  const secondActionLabel = currentStepIndex <= 0 ? undefined : "Back";

  const progress = activeSteps.length > 0
    ? ((currentStepIndex + 1) / activeSteps.length) * 100
    : 0;


  return (
    <>
      <Modal
        disabled={isSubmitting}
        actionDisabled={addressResolving || !isReady}
        isOpen={uiStore.modals.rent}
        testId="rent-modal"
        title={isCurated ? "List curated space" : currentStepDefinition.modalTitle}
        actionLabel={actionLabel}
        onSubmitAction={() => {
          const isLastStep = currentStepIndex === activeSteps.length - 1;
          if (isLastStep) {
            handleSubmit(onSubmit, (errors) => {
              if (!isCurated && (errors.terms || !signature?.url)) {
                toast.error("Please accept the terms and conditions and provide your signature");
              } else {
                toast.error("Please ensure all requirements in previous steps are correctly filled.");
              }
            })();
          } else {
            onNext();
          }
        }}
        secondaryActionLabel={secondActionLabel}
        secondaryActionAction={currentStepIndex <= 0 ? undefined : onBack}
        onCloseAction={closeForm}

        body={isReady ? (
          <>
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-3">
              <span>Step {currentStepIndex + 1} of {activeSteps.length}</span>
              <div className="flex-1 mx-2 bg-muted rounded-full h-2">
                <div
                  className="bg-foreground h-2 rounded-full transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
            {draftNotice && <DraftNotice message={draftNotice} onStartOver={startOver} />}
            <FailedUploads items={failedInForm} retrying={uploading} onRetry={retry} onRemove={removeFailedUpload} />
            <div key={listingId} data-testid={`rent-modal-step-${STEP_KEYS[step]}`}>
              {currentStepDefinition.render()}
            </div>
          </>
        ) : (
          <div role="status" aria-label="Loading your draft" className="flex h-full items-center justify-center">
            <Spinner size="lg" />
          </div>
        )}

        bodyRef={bodyRef}
        customWidth="md:w-5/6 lg:w-4/6 xl:w-3/6"
        customHeight="h-[90vh]"
      />

      {isSubmitting && (
        <LoadingOverlay title="Creating your listing" description="Uploading images and setting up your space…" />
      )}

      <RentSuccessModal
        isOpen={showSuccessModal}
        onCloseAction={() => setShowSuccessModal(false)}
        needsVerification={needsVerification}
        isCurated={createdCurated}
      />
    </>
  );
}
