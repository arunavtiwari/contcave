export enum STEPS {
  LISTING_TYPE = -1,
  CATEGORY = 0,
  LOCATION,
  IMAGES,
  VIDEO,
  DESCRIPTION,
  AMENITIES,
  ADDONS,
  OTHERDETAILS,
  CUSTOMTERMS,
  SETS,
  PACKAGES,
  VERIFICATION,
  TERMS,
  EQUIPMENT,
  ACCESS,
}

export const STEP_TEST_IDS: Record<STEPS, string> = {
  [STEPS.LISTING_TYPE]: "listing-type",
  [STEPS.CATEGORY]: "category",
  [STEPS.LOCATION]: "location",
  [STEPS.IMAGES]: "images",
  [STEPS.VIDEO]: "video",
  [STEPS.DESCRIPTION]: "description",
  [STEPS.AMENITIES]: "amenities",
  [STEPS.ADDONS]: "addons",
  [STEPS.OTHERDETAILS]: "other-details",
  [STEPS.CUSTOMTERMS]: "custom-terms",
  [STEPS.SETS]: "sets",
  [STEPS.PACKAGES]: "packages",
  [STEPS.VERIFICATION]: "verification",
  [STEPS.TERMS]: "terms",
  [STEPS.EQUIPMENT]: "equipment",
  [STEPS.ACCESS]: "access",
};

export const getActiveSteps = (hasSets: boolean, listingType: "STANDARD" | "CURATED", isContcave: boolean) => {
  if (listingType === "CURATED") {
    return [
      ...(isContcave ? [STEPS.LISTING_TYPE] : []),
      STEPS.CATEGORY,
      STEPS.LOCATION,
      STEPS.ACCESS,
      STEPS.IMAGES,
      STEPS.DESCRIPTION,
      STEPS.AMENITIES,
      STEPS.EQUIPMENT,
      STEPS.OTHERDETAILS,
      STEPS.CUSTOMTERMS,
    ];
  }
  return [
    ...(isContcave ? [STEPS.LISTING_TYPE] : []),
    STEPS.CATEGORY,
    STEPS.LOCATION,
    STEPS.ACCESS,
    STEPS.IMAGES,
    STEPS.VIDEO,
    STEPS.DESCRIPTION,
    STEPS.AMENITIES,
    STEPS.ADDONS,
    STEPS.EQUIPMENT,
    STEPS.OTHERDETAILS,
    STEPS.CUSTOMTERMS,
    ...(hasSets ? [STEPS.SETS] : []),
    STEPS.PACKAGES,
    STEPS.VERIFICATION,
    STEPS.TERMS,
  ];
};
