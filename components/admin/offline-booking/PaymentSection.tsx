import { Controller } from "react-hook-form";
import { FiCreditCard } from "react-icons/fi";

import FormCard from "@/components/admin/offline-booking/FormCard";
import { PAYMENT_METHOD_OPTIONS, PAYMENT_TERMS_PRESETS } from "@/components/admin/offline-booking/options";
import type { OfflineBooking } from "@/components/admin/offline-booking/useOfflineBooking";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";
import ToggleChip from "@/components/ui/ToggleChip";

export default function PaymentSection({ booking: { form, isPending } }: { booking: OfflineBooking }) {
  const { register, control, setValue, formState: { errors } } = form;

  return (
    <FormCard icon={FiCreditCard} title="4. Payment terms & internal notes" subtitle="Internal payment tracking and offline payment terms">
      <div className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Controller
            name="paymentMadeVia"
            control={control}
            render={({ field }) => (
              <Select
                id="paymentMadeVia"
                label="Payment made via"
                required
                options={PAYMENT_METHOD_OPTIONS}
                value={field.value}
                onChange={field.onChange}
                disabled={isPending}
              />
            )}
          />

          <div>
            <Input
              id="paymentTerms"
              label="Payment terms"
              required
              register={register("paymentTerms")}
              error={errors.paymentTerms?.message}
              disabled={isPending}
              placeholder="e.g. 100% advance received offline"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {PAYMENT_TERMS_PRESETS.map((preset) => (
                <ToggleChip key={preset} size="xs" onClick={() => setValue("paymentTerms", preset, { shouldValidate: true })}>
                  {preset}
                </ToggleChip>
              ))}
            </div>
          </div>
        </div>

        <Textarea
          id="internalNotes"
          label="Internal notes (optional)"
          placeholder="e.g. Booking taken directly via studio manager phone call. Payment verified via bank statement."
          {...register("internalNotes")}
          disabled={isPending}
          rows={2}
        />
      </div>
    </FormCard>
  );
}
