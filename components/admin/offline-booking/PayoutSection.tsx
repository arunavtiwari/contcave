import { Controller } from "react-hook-form";
import { FiPieChart } from "react-icons/fi";

import FormCard from "@/components/admin/offline-booking/FormCard";
import { NON_GST_MODEL_OPTIONS } from "@/components/admin/offline-booking/options";
import type { OfflineBooking } from "@/components/admin/offline-booking/useOfflineBooking";
import PayoutBreakdownTable from "@/components/admin/PayoutBreakdownTable";
import Checkbox from "@/components/ui/Checkbox";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { panFromGstin } from "@/lib/payout/breakdown";
import { formatINR } from "@/lib/utils";

export default function PayoutSection({ booking: { form, isPending, selectedStudio, payoutBreakdown } }: { booking: OfflineBooking }) {
  const { register, control, setValue, watch, formState: { errors } } = form;
  const watchNonGstModel = watch("nonGstModel");
  const watchHasNoPan = watch("studioHasNoPan");
  const studioHasGstin = Boolean(selectedStudio?.gstin);
  const isV2Booking = Boolean(selectedStudio?.isV2);

  return (
    <FormCard
      icon={FiPieChart}
      title="5. Payout breakdown"
      subtitle="Commission, GST, TCS and TDS, and what the studio receives. Saved with the booking."
    >
      <div className="mt-4 space-y-4">
        {isV2Booking ? null : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            id="commissionPercent" placeholder="e.g. 12"
            label="Commission %"
            type="number"
            step="0.5"
            inputMode="decimal"
            min="0"
            required
            register={register("commissionPercent", { valueAsNumber: true })}
            error={errors.commissionPercent?.message}
            disabled={isPending}
          />

          {selectedStudio && !studioHasGstin ? (
            <>
              <Controller
                name="nonGstModel"
                control={control}
                render={({ field }) => (
                  <Select
                    id="nonGstModel"
                    label="Non-GST studio model"
                    required
                    options={NON_GST_MODEL_OPTIONS}
                    value={field.value}
                    onChange={field.onChange}
                    disabled={isPending}
                    error={errors.nonGstModel?.message}
                  />
                )}
              />
              <Input
                id="studioPan"
                label="Studio PAN"
                register={register("studioPan")}
                error={errors.studioPan?.message}
                disabled={isPending || watchHasNoPan}
                placeholder="ABCDE1234F"
                description="Sets the 194C rate: 1% individual/HUF, 2% others"
              />
            </>
          ) : selectedStudio ? (
            <div className="sm:col-span-2 text-xs text-muted-foreground self-center">
              GST studio (model A). PAN read from the GSTIN:{" "}
              <span className="font-mono text-foreground">{panFromGstin(selectedStudio.gstin) || "unreadable"}</span>
            </div>
          ) : null}
        </div>
        )}

        {selectedStudio && !studioHasGstin && !isV2Booking ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {watchNonGstModel === "principal" ? (
              <Input
                id="customStudioPrice" placeholder="e.g. 4500"
                label="Custom studio price (optional)"
                type="number"
                formatPrice
                register={register("customStudioPrice", {
                  setValueAs: (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
                })}
                error={errors.customStudioPrice?.message}
                disabled={isPending}
                description="Overrides the booking value for the studio's share"
              />
            ) : <div />}
            <div className="sm:col-span-2 self-center">
              <Checkbox
                id="studioHasNoPan"
                label="Studio has no PAN (TDS at 20%)"
                checked={Boolean(watchHasNoPan)}
                onCheckedChange={(checked) => {
                  setValue("studioHasNoPan", checked, { shouldValidate: true });
                  if (checked) setValue("studioPan", "", { shouldValidate: true });
                }}
                disabled={isPending}
              />
            </div>
          </div>
        ) : null}

        {payoutBreakdown ? (
          <>
            <PayoutBreakdownTable breakdown={payoutBreakdown} v2={isV2Booking} />
            <p className="text-[11px] text-muted-foreground">
              Booked through ContCave by this studio owner so far this FY: {formatINR(selectedStudio?.ownerFyGrossSoFar ?? 0)} (ex-GST), used for the TDS thresholds.
            </p>
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-3.5 text-center text-xs text-muted-foreground">
            Select a studio and enter a price to see the payout breakdown.
          </div>
        )}
      </div>
    </FormCard>
  );
}
