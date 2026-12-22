import { type DayKey, toDayKey } from "@/types/scheduling";

const JS_WEEK: DayKey[] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export function openWeekdays(startDay?: string, endDay?: string): number[] {
    const start = toDayKey(startDay);
    const end = toDayKey(endDay);
    if (!start || !end) return EVERY_DAY;

    const startIndex = JS_WEEK.indexOf(start);
    const endIndex = JS_WEEK.indexOf(end);
    return EVERY_DAY.filter((day) =>
        startIndex <= endIndex ? day >= startIndex && day <= endIndex : day >= startIndex || day <= endIndex
    );
}
