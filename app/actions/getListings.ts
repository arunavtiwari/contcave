"use server";

import { ListingService } from "@/lib/listing/service";

export interface IListingsParams {
  date?: string;
  locationValue?: string;
  category?: string;
  type?: string;
  venueTypes?: string;
  aesthetics?: string;
  setFeatures?: string;
  hasSets?: string;
}

export default async function getListings(params: IListingsParams) {
  try {
    return await ListingService.getListings({
      ...params,
      hasSets: params.hasSets === "true",
    });
  } catch (error: unknown) {
    throw new Error(error instanceof Error ? error.message : "An unknown error occurred");
  }
}
