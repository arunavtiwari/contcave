"use client";

import { FiArrowRight } from "react-icons/fi";

import { useBrowseLocation } from "@/hooks/useBrowseLocation";
import { trackLead } from "@/lib/analytics/tracking";
import { formatDistanceKm } from "@/lib/listing/browseLocation";
import { ANOTHER_CITY_KM, findRegion } from "@/lib/listing/regions";
import { buildWhatsAppUrl, cityRequestMessage } from "@/lib/whatsapp/urls";
import type { StudioFeedPage } from "@/types/listing";

type Props = {
    nearest: StudioFeedPage["nearest"];
};

export default function NoNearbyStudiosBanner({ nearest }: Props) {
    const { location } = useBrowseLocation();

    if (!location || !nearest || nearest.km <= ANOTHER_CITY_KM) return null;

    const place = findRegion(location.region)?.name ?? location.label;

    return (
        <div className="mb-6 rounded-2xl border border-border bg-muted/50 p-4 sm:p-5">
            <p className="text-sm leading-relaxed text-foreground">
                <strong className="font-bold">No studios in {place} yet</strong> — we&apos;re showing the closest
                ones instead.
                {nearest.city && ` The nearest is in ${nearest.city}, about ${formatDistanceKm(nearest.km)} away.`}
            </p>
            <a
                href={buildWhatsAppUrl(cityRequestMessage(place))}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackLead({ source: "no_studios_in_city", city: place })}
                data-tracking-ignore="whatsapp"
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-foreground underline underline-offset-4 hover:opacity-80"
            >
                Ask us to find you a space in {place}
                <FiArrowRight size={15} aria-hidden="true" />
            </a>
        </div>
    );
}
