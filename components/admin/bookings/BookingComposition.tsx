import type { AdminBookingDetail } from "@/app/actions/adminBookingActions";
import { normalizeAddons } from "@/components/admin/bookings/bookingDetailFormat";
import { CompactPill } from "@/components/admin/bookings/shared";
import { DetailLabel, DetailSection } from "@/components/ui/DetailList";
import { formatINR } from "@/lib/utils";

export default function BookingComposition({ detail }: { detail: AdminBookingDetail }) {
  const addons = normalizeAddons(detail.selectedAddons);

  return (
    <DetailSection title="Booking composition">
      <div className="grid gap-4 lg:grid-cols-3">
        <div>
          <DetailLabel>Package</DetailLabel>
          {detail.selectedPackage ? (
            <div className="mt-2 rounded-lg border border-border p-3">
              <div className="font-medium text-foreground">{detail.selectedPackage.title}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {detail.selectedPackage.durationHours}h | {formatINR(detail.selectedPackage.offeredPrice)}
              </div>
              {detail.selectedPackage.description ? (
                <p className="mt-2 text-sm text-muted-foreground">{detail.selectedPackage.description}</p>
              ) : null}
              {detail.selectedPackage.features.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {detail.selectedPackage.features.map((feature) => (
                    <CompactPill key={feature} label={feature} variant="secondary" />
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">No package selected</div>
          )}
        </div>

        <div>
          <DetailLabel>Sets</DetailLabel>
          {detail.selectedSets.length > 0 ? (
            <div className="mt-2 space-y-2">
              {detail.selectedSets.map((set) => (
                <div key={set.id} className="rounded-lg border border-border p-3">
                  <div className="font-medium text-foreground">{set.name}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{formatINR(set.price)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">
              {detail.listing.hasSets ? "No set information stored" : "Full studio booking"}
            </div>
          )}
        </div>

        <div>
          <DetailLabel>Add-ons</DetailLabel>
          {addons.length > 0 ? (
            <div className="mt-2 space-y-2">
              {addons.map((addon) => (
                <div key={`${addon.name}-${addon.qty}`} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <span className="min-w-0 wrap-break-word text-sm font-medium">{addon.name}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{addon.qty} x {formatINR(addon.price)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-2 text-sm text-muted-foreground">No add-ons selected</div>
          )}
        </div>
      </div>
    </DetailSection>
  );
}
