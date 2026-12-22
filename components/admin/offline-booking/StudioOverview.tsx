import { FiLayers, FiPackage } from "react-icons/fi";

import Pill from "@/components/ui/Pill";
import type { AdminStudioOption } from "@/lib/admin/offlineBooking";
import { formatINR } from "@/lib/utils";

export default function StudioOverview({ studio: selectedStudio }: { studio: AdminStudioOption }) {
  return (
    <div className="rounded-xl border border-border bg-background p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="font-semibold text-sm text-foreground">{selectedStudio.title}</h4>
          <p className="text-xs text-muted-foreground mt-0.5">{selectedStudio.address}</p>
        </div>
        <div className="flex items-center gap-2">
          <Pill label={`${formatINR(selectedStudio.price)}/hr`} variant="neutral" size="xs" />
          {selectedStudio.hasSets && selectedStudio.sets.length > 0 && (
            <Pill label={`${selectedStudio.sets.length} sets`} variant="secondary" size="xs" />
          )}
          {selectedStudio.packages.length > 0 && (
            <Pill label={`${selectedStudio.packages.length} packages`} variant="neutral" size="xs" />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-border text-xs">
        <div>
          <span className="text-muted-foreground block text-[11px]">Space owner / host:</span>
          <span className="font-medium text-foreground inline-flex items-center gap-1.5 mt-0.5">
            {selectedStudio.hostName || "Host"}
            {selectedStudio.hostIsVerified && (
              <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                Verified
              </span>
            )}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block text-[11px]">Owner phone:</span>
          <span className="font-medium text-foreground mt-0.5 block">
            {selectedStudio.hostPhone || "N/A"}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block text-[11px]">Owner email:</span>
          <span className="mt-0.5 block wrap-break-word font-medium text-foreground">
            {selectedStudio.hostEmail || "N/A"}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block text-[11px]">Bank / payout info:</span>
          <span className="font-medium text-foreground mt-0.5 block">
            {selectedStudio.bankAccountLast4 ? (
              <span className="font-mono text-[11px]">
                ••••{selectedStudio.bankAccountLast4} {selectedStudio.bankIfsc ? `(${selectedStudio.bankIfsc})` : ""}
              </span>
            ) : (
              <span className="text-muted-foreground italic text-[11px]">No bank added</span>
            )}
          </span>
        </div>
      </div>

      <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          Studio GSTIN:{" "}
          <span className="font-mono text-foreground font-medium">
            {selectedStudio.gstin || "Non-GST / None"}
          </span>
        </span>
        <span className="text-muted-foreground text-[11px]">
          Property state: <span className="font-mono text-foreground font-medium">{selectedStudio.propertyStateCode ?? "Missing"}</span>
        </span>
      </div>
      {selectedStudio.gstin && selectedStudio.gstOwner !== "STUDIO" && (
        <p className="rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning-text">
          No company name on file for this GSTIN, so the invoice will be issued by ContCave. Ask the host to add it under Dashboard → Payments.
        </p>
      )}

      {selectedStudio.hasSets && selectedStudio.sets.length > 0 && (
        <div className="pt-2 border-t border-border/70 text-xs">
          <div className="flex items-center gap-1 text-muted-foreground font-medium mb-1.5">
            <FiLayers size={13} className="text-primary" />
            <span>Configured studio sets ({selectedStudio.sets.length}):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selectedStudio.sets.map((s) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/30 px-2 py-0.5 text-[11px] text-foreground"
              >
                <span className="font-medium">{s.name}</span>
                <span className="text-muted-foreground">
                  ({selectedStudio.setsHaveSamePrice && selectedStudio.unifiedSetPrice
                    ? `${formatINR(selectedStudio.unifiedSetPrice)}/hr`
                    : `${formatINR(s.price)}/hr`})
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {selectedStudio.packages.length > 0 && (
        <div className="pt-2 border-t border-border/70 text-xs">
          <div className="flex items-center gap-1 text-muted-foreground font-medium mb-1.5">
            <FiPackage size={13} className="text-primary" />
            <span>Configured studio packages ({selectedStudio.packages.length}):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selectedStudio.packages.map((pkg) => (
              <span
                key={pkg.id}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/30 px-2 py-0.5 text-[11px] text-foreground"
              >
                <span className="font-medium">{pkg.title}</span>
                <span className="text-muted-foreground">
                  ({pkg.durationHours}h — {formatINR(pkg.offeredPrice)})
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
