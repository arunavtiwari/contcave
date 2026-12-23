"use client";

import React from "react";

import { ConsentProvider } from "./ConsentProvider";
import InAppHistoryTracker from "./InAppHistoryTracker";
import SessionKeepAlive from "./SessionKeepAlive";

interface GlobalProvidersProps {
    children: React.ReactNode;
}

export default function GlobalProviders({ children }: GlobalProvidersProps) {
    return (
        <ConsentProvider>
            <SessionKeepAlive />
            <InAppHistoryTracker />
            {children}
        </ConsentProvider>
    );
}
