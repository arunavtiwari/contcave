import { useMemo } from "react";
import { Controller } from "react-hook-form";
import { FiClock } from "react-icons/fi";

import FormCard from "@/components/admin/offline-booking/FormCard";
import { BOOKING_MODE_OPTIONS, TIME_OPTIONS } from "@/components/admin/offline-booking/options";
import SetsPicker from "@/components/admin/offline-booking/SetsPicker";
import type { OfflineBooking } from "@/components/admin/offline-booking/useOfflineBooking";
import DatePicker from "@/components/ui/DatePicker";
import Input from "@/components/ui/Input";
import Select, { type SelectOption } from "@/components/ui/Select";
import { GST_PERCENT } from "@/constants/gst";
import { addGst } from "@/lib/pricing";
import { formatINR } from "@/lib/utils";

export default function ScheduleSection({ booking }: { booking: OfflineBooking }) {
  const { form, isPending, selectedStudio, selectedSetIds, selectSets, selectPackage, changeBookingType, changeStartTime, changeHours } = booking;
  const { register, control, watch, formState: { errors } } = form;
  const watchPrice = watch("price");
  const priceWithGst = Number.isFinite(watchPrice) && watchPrice > 0
    ? addGst(watchPrice)
    : null;

  const packageOptions: SelectOption[] = useMemo(() => {
    if (!selectedStudio || selectedStudio.packages.length === 0) return [];
    return selectedStudio.packages.map((p) => ({
      value: p.id,
      label: `${p.title} (${p.durationHours}h) — ${formatINR(p.offeredPrice)}`,
    }));
  }, [selectedStudio]);

  return (
    <FormCard icon={FiClock} title="3. Booking schedule & price" subtitle="Specify the session duration and agreed booking price">
      <div className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Controller
            name="bookingDate"
            control={control}
            render={({ field }) => (
              <DatePicker
                id="bookingDate"
                label="Booking date"
                required
                value={field.value}
                onChange={(val) => field.onChange(val)}
                error={errors.bookingDate?.message}
                disabled={isPending}
                size="sm"
              />
            )}
          />

          <Controller
            name="bookingType"
            control={control}
            render={({ field }) => (
              <Select
                id="bookingType"
                label="Booking mode"
                required
                options={BOOKING_MODE_OPTIONS}
                value={field.value === "PACKAGE" ? "PACKAGE" : "HOURLY"}
                onChange={(mode) => {
                  const nextVal = mode === "PACKAGE" ? "PACKAGE" : "HOURLY";
                  field.onChange(nextVal);
                  changeBookingType(nextVal);
                }}
                disabled={isPending}
              />
            )}
          />

          {watch("bookingType") === "PACKAGE" ? (
            packageOptions.length > 0 ? (
              <Controller
                name="packageId"
                control={control}
                render={({ field }) => (
                  <Select
                    id="packageId"
                    label="Select package"
                    required
                    options={packageOptions}
                    value={field.value}
                    onChange={selectPackage}
                    disabled={isPending}
                    error={errors.packageId?.message}
                  />
                )}
              />
            ) : (
              <Input
                id="packageName"
                label="Package name"
                required
                register={register("packageName")}
                error={errors.packageName?.message}
                disabled={isPending}
                placeholder="e.g. 8-hour full day shoot"
                description="This studio has no pre-set packages"
              />
            )
          ) : (
            <Input
              id="hoursBooked" placeholder="e.g. 4"
              label="Duration (hours)"
              inputMode="decimal"
              required
              register={register("hoursBooked", { setValueAs: Number })}
              error={errors.hoursBooked?.message}
              disabled={isPending}
              onChange={(e) => changeHours(Number(e.target.value) || 0)}
            />
          )}
        </div>

        {selectedStudio && selectedStudio.hasSets && selectedStudio.sets.length > 0 && (
          <SetsPicker studio={selectedStudio} selectedSetIds={selectedSetIds} disabled={isPending} onChange={selectSets} />
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Controller
            name="startTime"
            control={control}
            render={({ field }) => (
              <Select
                id="startTime"
                label="Start time"
                required
                options={TIME_OPTIONS}
                value={field.value}
                onChange={changeStartTime}
                disabled={isPending}
              />
            )}
          />

          <Controller
            name="endTime"
            control={control}
            render={({ field }) => (
              <Select
                id="endTime"
                label="End time (auto-calculated)"
                required
                options={TIME_OPTIONS}
                value={field.value}
                onChange={field.onChange}
                disabled={isPending}
              />
            )}
          />

          <Input
            id="price" placeholder="e.g. 5000"
            label="Agreed price (₹ INR, excl. GST)"
            type="number"
            required
            formatPrice
            register={register("price", { valueAsNumber: true })}
            error={errors.price?.message}
            disabled={isPending}
            description={priceWithGst
              ? `+ ${GST_PERCENT}% GST ${formatINR(priceWithGst.gstAmount)} · Customer pays ${formatINR(priceWithGst.total)}`
              : "Pre-filled based on selection, but freely editable"}
          />
        </div>
      </div>
    </FormCard>
  );
}
