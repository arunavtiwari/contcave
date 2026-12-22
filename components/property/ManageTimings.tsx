"use client";

import { format, getDay, isSameDay, startOfToday } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { getDayStatusAction, updateDayStatusAction } from "@/app/actions/listingActions";
import Button from "@/components/ui/Button";
import Calendar from "@/components/ui/Calendar";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import Select, { type SelectOption } from "@/components/ui/Select";
import Skeleton from "@/components/ui/Skeleton";
import Switch from "@/components/ui/Switch";
import { DAY_TIME_OPTIONS } from "@/constants/timeSlots";
import { formatDisplayTime } from "@/lib/chat/displayUtils";
import { toHHMM } from "@/lib/scheduling";
import { cn } from "@/lib/utils";
import { openWeekdays } from "@/lib/utils/operationalDays";

function withCurrent(value: string): SelectOption[] {
    if (!value || DAY_TIME_OPTIONS.some((option) => option.value === value)) return DAY_TIME_OPTIONS;
    return [...DAY_TIME_OPTIONS, { value, label: formatDisplayTime(value) }].sort((a, b) => a.value.localeCompare(b.value));
}

const SelectSkeleton = () => (
    <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-12 rounded-md" />
        <Skeleton className="h-10 w-full rounded-xl" />
    </div>
);

const toOptionValue = (time: string): string => toHHMM(time) ?? "00:00";

type Props = {
    listingId: string;
    defaultStartTime: string;
    defaultEndTime: string;
    defaultStartDay?: string;
    defaultEndDay?: string;
};

export default function ManageTimings({
    listingId,
    defaultStartTime,
    defaultEndTime,
    defaultStartDay,
    defaultEndDay,
}: Props) {
    const openDays = useMemo(() => openWeekdays(defaultStartDay, defaultEndDay), [defaultStartDay, defaultEndDay]);

    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const [isListingActive, setIsListingActive] = useState(true);
    const [startTime, setStartTime] = useState<string>(toOptionValue(defaultStartTime));
    const [endTime, setEndTime] = useState<string>(toOptionValue(defaultEndTime));
    const [loading, setLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        let cancelled = false;
        const fetchData = async () => {
            const formattedDate = format(selectedDate, "yyyy-MM-dd");
            setLoading(true);
            try {
                const data = await getDayStatusAction(listingId, formattedDate);
                if (cancelled) return;
                setIsListingActive(data?.listingActive ?? true);
                setStartTime(toOptionValue(data?.startTime ?? defaultStartTime));
                setEndTime(toOptionValue(data?.endTime ?? defaultEndTime));
            } catch (e) {
                console.error("[ManageTimings] Failed to fetch day status", e);
                if (!cancelled) {
                    setIsListingActive(true);
                    setStartTime(toOptionValue(defaultStartTime));
                    setEndTime(toOptionValue(defaultEndTime));
                    toast.error("Failed to load timings for the selected date");
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void fetchData();
        return () => {
            cancelled = true;
        };
    }, [selectedDate, listingId, defaultStartTime, defaultEndTime]);

    const handleDateChange = (newDate: Date | null) => {
        if (!newDate || isSameDay(selectedDate, newDate)) return;
        setSelectedDate(newDate);
    };

    const handleSave = async () => {
        const payload = {
            listingId,
            date: format(selectedDate, "yyyy-MM-dd"),
            listingActive: isListingActive,
            startTime,
            endTime,
        };
        setIsSaving(true);
        try {
            const res = await updateDayStatusAction(payload);
            if (res.success) {
                toast.success("Timings saved");
            } else {
                toast.error(res.error || "Timings could not be saved");
            }
        } catch (e) {
            console.error("[ManageTimings] Failed to save day status", e);
            toast.error("Timings could not be saved");
        } finally {
            setIsSaving(false);
        }
    };


    if (!mounted) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8 rounded-2xl border border-border bg-background p-4 sm:p-6 md:flex-row md:items-start">
            <Calendar
                selected={selectedDate}
                onSelect={handleDateChange}
                minDate={startOfToday()}
                isDateDisabled={(day) => !openDays.includes(getDay(day))}
                className="w-full shrink-0 rounded-xl border border-border p-3 md:w-80"
            />

            <div className="flex min-w-0 flex-1 flex-col gap-6">
                <div>
                    <h3 className="text-lg font-semibold text-foreground">{format(selectedDate, "EEEE d MMMM")}</h3>
                    <p className="text-sm text-muted-foreground">Change the hours for this day only.</p>
                </div>

                <Switch
                    label="Open for bookings"
                    checked={isListingActive}
                    onChange={setIsListingActive}
                    disabled={loading}
                    variant="horizontal"
                />

                <div className="grid grid-cols-2 gap-3">
                    {loading ? (
                        <>
                            <SelectSkeleton />
                            <SelectSkeleton />
                        </>
                    ) : (
                        <>
                            <Select
                                id="dayStart"
                                label="Start"
                                options={withCurrent(startTime)}
                                value={startTime}
                                onChange={setStartTime}
                                disabled={!isListingActive}
                                size="sm"
                            />
                            <Select
                                id="dayEnd"
                                label="End"
                                options={withCurrent(endTime)}
                                value={endTime}
                                onChange={setEndTime}
                                disabled={!isListingActive}
                                size="sm"
                            />
                        </>
                    )}
                </div>

                <MobileActionBar>
                    <Button label="Save" onClick={handleSave} loading={isSaving} disabled={loading || isSaving} className={cn("w-full sm:w-fit", MOBILE_BAR_BUTTON)} />
                </MobileActionBar>
            </div>
        </div>
    );
}

