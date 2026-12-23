import Skeleton from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

export const CALENDAR_FRAME = "h-full w-full select-none rounded-2xl border border-border bg-background p-4 md:p-5";

const TOOLBAR_BUTTON = "h-10 rounded-xl";
const WEEKDAYS = 7;
const MONTH_DAYS = 6 * WEEKDAYS;

function MonthGridSkeleton() {
    return (
        <div className="grid grid-cols-7 overflow-hidden rounded-xl border-l border-t border-border max-md:hidden">
            {Array.from({ length: WEEKDAYS }, (_, index) => (
                <div key={index} className="flex h-[47px] items-center justify-center border-b border-r border-border bg-foreground/2">
                    <Skeleton className="h-3 w-8 rounded" />
                </div>
            ))}
            {Array.from({ length: MONTH_DAYS }, (_, index) => (
                <div key={index} className="flex h-[87px] justify-end border-b border-r border-border p-2">
                    <Skeleton className="h-5 w-5 rounded" />
                </div>
            ))}
        </div>
    );
}

/** Mirrors the FullCalendar layout: a month grid on desktop and a week list on phones. */
export default function CalendarSkeleton() {
    return (
        <div className={CALENDAR_FRAME} aria-busy="true">
            <div className="mb-6 flex items-center justify-between">
                <div className="flex gap-1.5">
                    <Skeleton className={cn(TOOLBAR_BUTTON, "w-[55px]")} />
                    <Skeleton className={cn(TOOLBAR_BUTTON, "w-[55px]")} />
                    <Skeleton className={cn(TOOLBAR_BUTTON, "ml-1 w-[74px] max-md:hidden")} />
                </div>
                <Skeleton className="h-7 w-38 rounded-lg" />
                <div className="flex gap-1.5 max-md:hidden">
                    <Skeleton className={cn(TOOLBAR_BUTTON, "w-[77px]")} />
                    <Skeleton className={cn(TOOLBAR_BUTTON, "w-[72px]")} />
                    <Skeleton className={cn(TOOLBAR_BUTTON, "w-[60px]")} />
                </div>
            </div>
            <MonthGridSkeleton />
            <Skeleton className="h-[186px] w-full md:hidden" />
        </div>
    );
}
