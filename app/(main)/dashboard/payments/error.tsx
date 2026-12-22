"use client";

import DashboardError, { type RouteErrorProps } from "@/components/layout/DashboardError";

export default function PaymentsError(props: RouteErrorProps) {
    return (
        <DashboardError
            {...props}
            context="Payments"
            title="Failed to load payments"
            subtitle="We couldn't retrieve your payment history. Please try again."
        />
    );
}
