import { useMemo } from "react";
import { FiHome } from "react-icons/fi";

import FormCard from "@/components/admin/offline-booking/FormCard";
import StudioOverview from "@/components/admin/offline-booking/StudioOverview";
import StudioOverviewSkeleton from "@/components/admin/offline-booking/StudioOverviewSkeleton";
import type { OfflineBooking } from "@/components/admin/offline-booking/useOfflineBooking";
import { useOfflineStudios } from "@/components/admin/offline-booking/useOfflineStudios";
import Combobox from "@/components/ui/Combobox";
import type { SelectOption } from "@/components/ui/Select";

export default function StudioSection({ booking }: { booking: OfflineBooking }) {
  const { selectedStudio, selectedStudioId, isLoadingStudio, isPending, selectStudio } = booking;
  const { errors } = booking.form.formState;
  const { studios, isLoadingStudios } = useOfflineStudios();

  const studioOptions: SelectOption[] = useMemo(() => {
    return studios.map((s) => ({
      value: s.id,
      label: `${s.title} — ${s.hostName || "Host"} (${s.address})`,
    }));
  }, [studios]);

  return (
    <FormCard icon={FiHome} title="1. Studio selection" subtitle="Select a verified studio from the ContCave platform">
      <div className="mt-4 space-y-3">
        <div>
          <Combobox
            id="studioSelect"
            label="Select studio from platform"
            required
            placeholder={isLoadingStudios ? "Loading ContCave studios…" : "Select a studio"}
            searchPlaceholder="Search by studio name, host or location"
            emptyText="No studio found"
            options={studioOptions}
            value={selectedStudioId}
            onChange={(studioId) => void selectStudio(studioId)}
            disabled={isLoadingStudios || isLoadingStudio || isPending}
            error={errors.listingId?.message}
          />
        </div>

        {isLoadingStudio ? (
          <StudioOverviewSkeleton />
        ) : selectedStudio ? (
          <StudioOverview studio={selectedStudio} />
        ) : (
          <div className="rounded-xl border border-dashed border-border p-3.5 text-center text-xs text-muted-foreground">
            Please choose a studio from the dropdown above to load its sets, packages, and auto-populate rates.
          </div>
        )}
      </div>
    </FormCard>
  );
}
