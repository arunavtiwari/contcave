import { bookingSummary, type BookingSummaryInput, type SummaryLine } from "@/lib/chat/bookingDisplay";
import { cn, formatINR } from "@/lib/utils";

interface BookingBreakdownProps {
    booking: BookingSummaryInput;
    extraDetails?: SummaryLine[];
    className?: string;
}

const rowClass = "flex items-start justify-between gap-4";

export default function BookingBreakdown({ booking, extraDetails = [], className }: BookingBreakdownProps) {
    const { details, charges, total } = bookingSummary(booking);

    return (
        <div className={cn("flex flex-col gap-4 text-sm", className)}>
            <dl className="flex flex-col gap-2">
                {[...extraDetails, ...details].map((item) => (
                    <div key={item.label} className={rowClass}>
                        <dt className="shrink-0 text-muted-foreground">{item.label}</dt>
                        <dd className="min-w-0 break-words text-right font-medium text-foreground">{item.value}</dd>
                    </div>
                ))}
            </dl>
            <dl className="flex flex-col gap-2 border-t border-border pt-4">
                {charges.map((line) => (
                    <div key={line.label} className={rowClass}>
                        <dt className="text-muted-foreground">{line.label}</dt>
                        <dd className="text-right tabular-nums text-foreground">{formatINR(line.amount)}</dd>
                    </div>
                ))}
                <div className={cn(rowClass, "items-center text-base font-semibold text-foreground")}>
                    <dt>Total</dt>
                    <dd className="tabular-nums">{formatINR(total)}</dd>
                </div>
            </dl>
        </div>
    );
}
