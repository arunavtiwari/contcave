import { GST_PERCENT } from "@/constants/gst";
import { pluralize } from "@/lib/strings";
import { formatINR } from "@/lib/utils";
import type { AdditionalSetPricingType, SetPricingResult } from "@/types/set";

type Props = {
  price: number;
  hours: number;
  packageTitle: string | null;
  setPricing: SetPricingResult | null;
  additionalSetPricingType: AdditionalSetPricingType | null;
  includedEquipmentLabel: string | null;
  bookingFee: number;
  addonsSum: number;
  platformFee: number;
  gstAmount: number;
  finalTotal: number;
};

export default function BookingPriceSummary({
  price,
  hours,
  packageTitle,
  setPricing,
  additionalSetPricingType,
  includedEquipmentLabel,
  bookingFee,
  addonsSum,
  platformFee,
  gstAmount,
  finalTotal,
}: Props) {
  return (
    <div className="p-4 flex flex-col text-muted-foreground gap-1.5" aria-live="polite">
      <div className="flex justify-between">
        {packageTitle !== null ? (
          <p>Package: {packageTitle}</p>
        ) : setPricing ? (
          <div className="flex-1">
            <p>Base booking ({setPricing.breakdown.includedSetName})</p>
            {setPricing.breakdown.additionalSets.map((s) => (
              <p key={s.id} className="text-sm text-muted-foreground">
                + {s.name} ({additionalSetPricingType === "HOURLY" ? `${formatINR(s.price)}/hr` : formatINR(s.price)})
              </p>
            ))}
            {setPricing.breakdown.packageTitle && (
              <p className="text-sm text-muted-foreground">
                + Package: {setPricing.breakdown.packageTitle}
              </p>
            )}
          </div>
        ) : (
          <p>
            Base booking fee {formatINR(price)} × {pluralize(hours, "hr")}
          </p>
        )}
        <p>{formatINR(bookingFee)}</p>
      </div>
      {includedEquipmentLabel && (
        <div className="flex justify-between gap-3">
          <p>Included equipment: {includedEquipmentLabel}</p>
          <p>{formatINR(0)}</p>
        </div>
      )}
      <div className="flex justify-between">
        <p>Addons</p>
        <p>{formatINR(addonsSum)}</p>
      </div>
      <div className="flex justify-between pb-3">
        <p>Platform fee</p>
        <p>{formatINR(platformFee)}</p>
      </div>
      <div className="flex justify-between pb-3 text-foreground">
        <p className="font-medium">GST ({GST_PERCENT}%)</p>
        <p className="font-medium">{formatINR(gstAmount)}</p>
      </div>
      <hr />
      <div className="flex justify-between pt-4 text-foreground">
        <p className="font-semibold">Total</p>
        <p className="font-semibold">{formatINR(finalTotal)}</p>
      </div>
    </div>
  );
}
