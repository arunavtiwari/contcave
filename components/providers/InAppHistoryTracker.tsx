"use client";

import { useTrackInAppHistory } from "@/hooks/useInAppBack";

export default function InAppHistoryTracker() {
    useTrackInAppHistory();
    return null;
}
