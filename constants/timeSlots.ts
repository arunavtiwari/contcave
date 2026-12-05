export const TIME_SLOTS = [
    "12:00 AM", "12:30 AM", "1:00 AM", "1:30 AM", "2:00 AM", "2:30 AM", "3:00 AM", "3:30 AM", "4:00 AM", "4:30 AM",
    "5:00 AM", "5:30 AM", "6:00 AM", "6:30 AM", "7:00 AM", "7:30 AM", "8:00 AM", "8:30 AM",
    "9:00 AM", "9:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM",
    "12:00 PM", "12:30 PM", "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM",
    "3:00 PM", "3:30 PM", "4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM",
    "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM",
    "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM", "11:30 PM",
    "12:00 AM",
];

/** Options whose value is the 12-hour label itself (opening hours, blocks). */
export const TIME_SLOT_OPTIONS = TIME_SLOTS.map((slot) => ({ value: slot, label: slot }));

/** A start can't be the closing midnight, and an end can't be the opening one, so each list holds every value once. */
export const START_TIME_OPTIONS = TIME_SLOT_OPTIONS.slice(0, -1);
export const END_TIME_OPTIONS = TIME_SLOT_OPTIONS.slice(1);

/** The day's 48 half-hours as 24-hour "HH:mm" values (day status), labelled in 12-hour time. */
export const DAY_TIME_OPTIONS = TIME_SLOTS.slice(0, 48).map((label, index) => ({
    value: `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
    label,
}));

export const OPENING_HOURS_MIN_START = "12:00 AM";
export const OPENING_HOURS_MAX_END = "12:00 AM";

