import { FiCheckCircle } from "react-icons/fi";

import PayoutBreakdownTable from "@/components/admin/PayoutBreakdownTable";
import Button from "@/components/ui/Button";
import { DetailLabel } from "@/components/ui/DetailList";
import type { OfflineBookingCreationResult } from "@/lib/admin/offlineBooking";

type Props = { created: OfflineBookingCreationResult; v2: boolean; onDone: () => void };

export default function BookingCreated({ created, v2, onDone }: Props) {
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 p-4">
        <FiCheckCircle className="mt-0.5 shrink-0 text-success" size={18} />
        <div className="text-sm">
          <div className="font-semibold text-foreground">Booking {created.bookingId} created</div>
          <div className="mt-0.5 text-muted-foreground">
            The tax invoice is issued when the booking ends.
          </div>
        </div>
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <DetailLabel>Receipt email</DetailLabel>
          <div className="mt-0.5 text-foreground">
            {!created.customerEmailProvided ? "Not sent: no customer email" : created.emailSent ? "Sent to the customer" : "Not sent yet; retry from Failures"}
          </div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <DetailLabel>WhatsApp</DetailLabel>
          <div className="mt-0.5 text-foreground">
            {!created.customerPhoneProvided ? "Not sent: no customer phone" : created.whatsappSent ? "Sent to the customer" : "Not sent"}
          </div>
        </div>
      </div>

      <div>
        <DetailLabel className="mb-2">Payout breakdown (saved)</DetailLabel>
        <PayoutBreakdownTable breakdown={created.payoutBreakdown} v2={v2} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        <Button label="Done" fit onClick={onDone} />
      </div>
    </div>
  );
}
