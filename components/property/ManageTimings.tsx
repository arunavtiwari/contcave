"use client";

import { format, getDay, isSameDay, startOfToday } from "date-fns";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { getDayStatusAction, updateDayStatusAction } from "@/app/actions/listingActions";
import Button from "@/components/ui/Button";
import Calendar, { CalendarSkeleton } from "@/components/ui/Calendar";
import FormField from "@/components/ui/FormField";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import Select, { type SelectOption } from "@/components/ui/Select";
import Skeleton from "@/components/ui/Skeleton";
import Switch from "@/components/ui/Switch";
import { DAY_TIME_OPTIONS } from "@/constants/timeSlots";
import { formatDisplayTime } from "@/lib/chat/displayUtils";
import { istToDateOnly, toHHMM } from "@/lib/scheduling";
import { cn } from "@/lib/utils";
import { openWeekdays } from "@/lib/utils/operationalDays";

function withCurrent(value: string): SelectOption[] {
    if (!value || DAY_TIME_OPTIONS.some((option) => option.value === value)) return DAY_TIME_OPTIONS;
    return [...DAY_TIME_OPTIONS, { value, label: formatDisplayTime(value) }].sort((a, b) => a.value.localeCompare(b.value));
}

const CALENDAR_CLASS = "w-full shrink-0 rounded-xl border border-border p-3 md:w-80";
const SAVE_CLASS = cn("w-full sm:w-fit", MOBILE_BAR_BUTTON);

const HoursSkeleton = () => (
    <>
        {["Start", "End"].map((label) => (
            <FormField key={label} label={label}>
                <Skeleton className="h-10 w-full" />
            </FormField>
        ))}
    </>
);

type TimingsPanelProps = {
    calendar: ReactNode;
    title: ReactNode;
    openSwitch: ReactNode;
    hours: ReactNode;
    saveButton: ReactNode;
};

const TimingsPanel = ({ calendar, title, openSwitch, hours, saveButton }: TimingsPanelProps) => (
    <div className="flex flex-col gap-8 rounded-2xl border border-border bg-background p-4 sm:p-6 md:flex-row md:items-start">
        {calendar}
        <div className="flex min-w-0 flex-1 flex-col gap-6">
            <div>
                {title}
                <p className="text-sm text-muted-foreground">Change the hours for this day only.</p>
            </div>
            {openSwitch}
            <div className="grid grid-cols-2 gap-3">{hours}</div>
            <MobileActionBar>{saveButton}</MobileActionBar>
        </div>
    </div>
);

export const ManageTimingsSkeleton = () => (
    <TimingsPanel
        calendar={<CalendarSkeleton month={istToDateOnly(new Date())} className={CALENDAR_CLASS} />}
        title={<Skeleton className="h-7 w-52 rounded-md" />}
        openSwitch={
            <FormField label="Open for bookings" variant="horizontal">
                <Skeleton className="h-[26px] w-12 rounded-full" />
            </FormField>
        }
        hours={<HoursSkeleton />}
        saveButton={<Skeleton className={cn("h-10 sm:w-[66px]", MOBILE_BAR_BUTTON)} />}
    />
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
    const [ready, setReady] = useState(false);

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
                if (!cancelled) {
                    setLoading(false);
                    setReady(true);
                }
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

    if (!ready) return <ManageTimingsSkeleton />;

    return (
        <TimingsPanel
            calendar={
                <Calendar
                    selected={selectedDate}
                    onSelect={handleDateChange}
                    minDate={startOfToday()}
                    isDateDisabled={(day) => !openDays.includes(getDay(day))}
                    className={CALENDAR_CLASS}
                />
            }
            title={<h3 className="text-lg font-semibold text-foreground">{format(selectedDate, "EEEE d MMMM")}</h3>}
            openSwitch={
                <Switch
                    label="Open for bookings"
                    checked={isListingActive}
                    onChange={setIsListingActive}
                    disabled={loading}
                    variant="horizontal"
                />
            }
            hours={
                loading ? (
                    <HoursSkeleton />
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
                )
            }
            saveButton={<Button label="Save" onClick={handleSave} loading={isSaving} disabled={loading || isSaving} className={SAVE_CLASS} />}
        />
    );
}
