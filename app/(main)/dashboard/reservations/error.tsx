"use client";

import DashboardError, { type RouteErrorProps } from "@/components/layout/DashboardError";

export default function ReservationsError(props: RouteErrorProps) {
    return (
        <DashboardError
            {...props}
            context="Reservations"
            title="Failed to load reservations"
            subtitle="We couldn't retrieve your reservations. Please try again."
        />
    );
}
