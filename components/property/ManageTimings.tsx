"use client";

import { format, getDay, isSameDay, startOfToday } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { getDayStatusAction, updateDayStatusAction } from "@/app/actions/listingActions";
import Button from "@/components/ui/Button";
import Calendar from "@/components/ui/Calendar";
import Select, { type SelectOption } from "@/components/ui/Select";
import Skeleton from "@/components/ui/Skeleton";
import Switch from "@/components/ui/Switch";
import { DAY_TIME_OPTIONS } from "@/constants/timeSlots";
import { formatDisplayTime } from "@/lib/chat/displayUtils";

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

const dayNameToIndex: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

type Props = {
    listingId: string;
    defaultStartTime: string;
    defaultEndTime: string;
    defaultStartDay?: string;
    defaultEndDay?: string;
};

function normalizeDayKey(key?: string): string | null {
    if (!key) return null;
    const k = key.trim().slice(0, 3).toLowerCase();
    return k in dayNameToIndex ? k : null;
}

function formatTime(input: string, period?: "AM" | "PM"): string {
    const s = String(input).trim();
    if (/^\d{1,2}:\d{2}$/.test(s)) return s;
    let hour = parseInt(s, 10);
    if (Number.isNaN(hour)) hour = 0;
    if (period === "PM" && hour < 12) hour += 12;
    if (period === "AM" && hour === 12) hour = 0;
    return `${String(hour).padStart(2, "0")}:00`;
}

export default function ManageTimings({
    listingId,
    defaultStartTime,
    defaultEndTime,
    defaultStartDay,
    defaultEndDay,
}: Props) {
    const startKey = useMemo(() => normalizeDayKey(defaultStartDay), [defaultStartDay]);
    const endKey = useMemo(() => normalizeDayKey(defaultEndDay), [defaultEndDay]);

    const isDayEnabled = (date: Date) => {
        if (!startKey || !endKey) return true;
        const dayIndex = getDay(date);
        const startIndex = dayNameToIndex[startKey];
        const endIndex = dayNameToIndex[endKey];
        if (startIndex <= endIndex) return dayIndex >= startIndex && dayIndex <= endIndex;
        return dayIndex >= startIndex || dayIndex <= endIndex;
    };

    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const [isListingActive, setIsListingActive] = useState(true);
    const [startTime, setStartTime] = useState<string>(formatTime(defaultStartTime, "AM"));
    const [endTime, setEndTime] = useState<string>(formatTime(defaultEndTime, "PM"));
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
                setStartTime(formatTime(data?.startTime ?? defaultStartTime, "AM"));
                setEndTime(formatTime(data?.endTime ?? defaultEndTime, "PM"));
            } catch (e) {
                console.error("[ManageTimings] Failed to fetch day status", e);
                if (!cancelled) {
                    setIsListingActive(true);
                    setStartTime(formatTime(defaultStartTime, "AM"));
                    setEndTime(formatTime(defaultEndTime, "PM"));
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
                isDateDisabled={(day) => !isDayEnabled(day)}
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
                                inputId="dayStart"
                                label="Start"
                                options={withCurrent(startTime)}
                                value={withCurrent(startTime).find((option) => option.value === startTime) ?? null}
                                onChange={(option) => option && setStartTime((option as SelectOption).value)}
                                isDisabled={!isListingActive}
                                size="sm"
                            />
                            <Select
                                inputId="dayEnd"
                                label="End"
                                options={withCurrent(endTime)}
                                value={withCurrent(endTime).find((option) => option.value === endTime) ?? null}
                                onChange={(option) => option && setEndTime((option as SelectOption).value)}
                                isDisabled={!isListingActive}
                                size="sm"
                            />
                        </>
                    )}
                </div>

                <Button label="Save" onClick={handleSave} loading={isSaving} disabled={loading || isSaving} className="w-full sm:w-fit" />
            </div>
        </div>
    );
}

