"use client";

import DashboardError, { type RouteErrorProps } from "@/components/layout/DashboardError";

export default function PropertiesError(props: RouteErrorProps) {
    return (
        <DashboardError
            {...props}
            context="Properties"
            title="Failed to load properties"
            subtitle="We couldn't retrieve your properties. Please try again."
        />
    );
}
