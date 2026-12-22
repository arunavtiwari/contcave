"use client";

import { useEffect } from "react";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";

export interface RouteErrorProps {
    error: Error & { digest?: string };
    reset: () => void;
}

interface DashboardErrorProps extends RouteErrorProps {
    title?: string;
    subtitle?: string;
    context?: string;
}

export default function DashboardError({
    error,
    reset,
    title = "Something went wrong",
    subtitle = "We encountered an error while loading this page.",
    context = "Dashboard",
}: DashboardErrorProps) {
    useEffect(() => {
        console.error(`[${context} Error]`, { message: error.message, digest: error.digest });
    }, [context, error]);

    return (
        <div className="flex flex-col items-center justify-center min-h-[40vh] gap-6 text-center">
            <Heading title={title} subtitle={subtitle} center />
            <Button label="Try again" onClick={() => reset()} fit />
        </div>
    );
}
