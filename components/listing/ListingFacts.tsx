import Divider from "@/components/ui/Divider";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";
import type { FullListing } from "@/types/listing";

type Props = {
  listing: Pick<FullListing, "operationalDays" | "operationalHours" | "carpetArea" | "maximumPax" | "minimumBookingHours" | "type">;
};

export default function ListingFacts({ listing }: Props) {
  const opDaysStart = listing.operationalDays?.start ?? "";
  const opDaysEnd = listing.operationalDays?.end ?? "";
  const opHoursStart = listing.operationalHours?.start ?? "";
  const opHoursEnd = listing.operationalHours?.end ?? "";
  const carpetArea = listing.carpetArea ?? "";
  const maximumPax = listing.maximumPax ?? 0;
  const minimumBookingHours = listing.minimumBookingHours ?? "";
  const type = Array.isArray(listing.type) ? listing.type : [];

  return (
    <>
      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Operational timings" variant="h5" />
        <div className="flex gap-10">
          {(opDaysStart || opDaysEnd) && (
            <div>
              <strong>
                {opDaysStart} {opDaysStart && opDaysEnd && "-"} {opDaysEnd}
              </strong>
            </div>
          )}
          {(opHoursStart || opHoursEnd) && (
            <div>
              {opHoursStart} {opHoursStart && opHoursEnd && "-"} {opHoursEnd}
            </div>
          )}
        </div>
      </div>

      <Divider />

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Additional information" variant="h5" />
        {(carpetArea || carpetArea === 0) && (
          <div className="flex gap-10">
            <div className="w-1/2">
              <strong>Carpet area</strong>
            </div>
            <div>{carpetArea || 0} sqft</div>
          </div>
        )}
        {(maximumPax || maximumPax === 0) && (
          <div className="flex gap-10">
            <div className="w-1/2">
              <strong>Max people</strong>
            </div>
            <div>{maximumPax} People</div>
          </div>
        )}
        {(minimumBookingHours || minimumBookingHours === 0) && (
          <div className="flex gap-10">
            <div className="w-1/2">
              <strong>Min booking hours</strong>
            </div>
            <div>{minimumBookingHours || 0} Hrs</div>
          </div>
        )}
      </div>

      <Divider />

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Listed services" variant="h5" />
        <div className="flex flex-wrap gap-2">
          {type.map((service: string, index: number) => (
            <Pill
              key={index}
              label={service}
              variant="secondary"
              size="sm"
            />
          ))}
          <p className="text-muted-foreground mt-3">
            <strong className="text-foreground">Note:</strong> Please utilize this space for its intended activities to make the most of your experience.
          </p>
        </div>
      </div>
    </>
  );
}
