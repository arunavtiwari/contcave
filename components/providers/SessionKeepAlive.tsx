"use client";

import { SessionProvider } from "next-auth/react";

/**
 * Renews the session cookie. Nothing reads the session on the client, so this stays beside the page:
 * wrapped around it, the session arriving mid-hydration would drop the page back to its skeleton.
 */
export default function SessionKeepAlive() {
    return <SessionProvider>{null}</SessionProvider>;
}
