"use client";

import React from "react";

import { ConsentProvider } from "./ConsentProvider";
import InAppHistoryTracker from "./InAppHistoryTracker";
import NextAuthProvider from "./NextAuthProvider";

interface GlobalProvidersProps {
    children: React.ReactNode;
}

export default function GlobalProviders({ children }: GlobalProvidersProps) {
    return (
        <NextAuthProvider>
            <ConsentProvider>
                <InAppHistoryTracker />
                {children}
            </ConsentProvider>
        </NextAuthProvider>
    );
}
