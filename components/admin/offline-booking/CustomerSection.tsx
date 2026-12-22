import { Controller } from "react-hook-form";
import { FiUser } from "react-icons/fi";

import FormCard from "@/components/admin/offline-booking/FormCard";
import type { OfflineBooking } from "@/components/admin/offline-booking/useOfflineBooking";
import GstStateSelect from "@/components/inputs/GstStateSelect";
import Checkbox from "@/components/ui/Checkbox";
import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";
import { offlineBookingNeedsRecipientAddress } from "@/schemas/offlineBooking";

export default function CustomerSection({ booking: { form, isPending, showCustomerGst, setShowCustomerGst } }: { booking: OfflineBooking }) {
  const { register, control, setValue, watch, formState: { errors } } = form;
  const needsRecipientAddress = offlineBookingNeedsRecipientAddress({ price: watch("price"), customerGst: watch("customerGst") });

  return (
    <FormCard
      icon={FiUser}
      title="2. Customer details"
      subtitle="Add an email to send the payment receipt and tax invoice, and a phone for WhatsApp. Leave them blank to skip."
    >
      <div className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            id="customerName"
            label="Customer name"
            register={register("customerName")}
            error={errors.customerName?.message}
            disabled={isPending}
            placeholder="Full name"
          />
          <Input
            id="customerPhone"
            label="Customer phone (for WhatsApp)"
            register={register("customerPhone")}
            error={errors.customerPhone?.message}
            disabled={isPending}
            placeholder="e.g. 9876543210"
            description="Blank = no WhatsApp"
          />
          <Input
            id="customerEmail"
            label="Customer email"
            type="email"
            register={register("customerEmail")}
            error={errors.customerEmail?.message}
            disabled={isPending}
            placeholder="client@example.com"
            description="Blank = no emails"
          />
          <Controller
            name="customerStateCode"
            control={control}
            render={({ field }) => (
              <GstStateSelect
                id="customerStateCode"
                label="Customer state"
                required
                value={field.value}
                onChange={field.onChange}
                error={errors.customerStateCode?.message}
              />
            )}
          />
        </div>

        {needsRecipientAddress && (
          <Textarea
            id="customerAddress"
            label="Customer address"
            required
            autoComplete="street-address"
            maxLength={500}
            placeholder="House, street, area, city, PIN code"
            {...register("customerAddress")}
            error={errors.customerAddress?.message}
            disabled={isPending}
          />
        )}

        <div>
          <Checkbox
            id="toggleCustomerGst"
            label="Add customer GST details (for tax invoice)"
            checked={showCustomerGst}
            onCheckedChange={(checked) => {
              setShowCustomerGst(checked);
              if (!checked) {
                setValue("customerGst", "");
                setValue("customerCompanyName", "");
                setValue("customerBillingAddress", "");
              }
            }}
            disabled={isPending}
          />

          {showCustomerGst && (
            <div className="mt-3 space-y-3 rounded-lg border border-border/80 bg-background/60 p-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  id="customerGst"
                  label="Customer GSTIN"
                  register={register("customerGst")}
                  error={errors.customerGst?.message}
                  disabled={isPending}
                  placeholder="e.g. 07BBBBB1111B1Z2"
                />
                <Input
                  id="customerCompanyName"
                  label="Company / firm name"
                  register={register("customerCompanyName")}
                  error={errors.customerCompanyName?.message}
                  disabled={isPending}
                  placeholder="Registered business name"
                />
              </div>
              <Input
                id="customerBillingAddress"
                label="Customer billing address"
                register={register("customerBillingAddress")}
                error={errors.customerBillingAddress?.message}
                disabled={isPending}
                placeholder="Registered billing address for invoice"
              />
            </div>
          )}
        </div>
      </div>
    </FormCard>
  );
}
