"use client";

import DashboardError, { type RouteErrorProps } from "@/components/layout/DashboardError";

export default function BookingsError(props: RouteErrorProps) {
    return (
        <DashboardError
            {...props}
            context="Bookings"
            title="Failed to load bookings"
            subtitle="We couldn't retrieve your bookings. Please try again."
        />
    );
}
