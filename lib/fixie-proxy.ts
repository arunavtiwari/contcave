import "server-only";

import type { Agent } from "https";
import { HttpsProxyAgent } from "https-proxy-agent";

let proxyAgent: Agent | null = null;
let proxyAgentError: Error | null = null;
let lastProxyCheck: number = 0;
const PROXY_CHECK_INTERVAL = 5 * 60 * 1000;

function getFixieUrl(): string | undefined {
    return process.env.FIXIE_URL;
}

function validateFixieUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return false;
        }
        if (!parsed.username || !parsed.password) {
            return false;
        }
        if (!parsed.hostname) {
            return false;
        }
        return true;
    } catch {
        return false;
    }
}

export function getFixieProxyAgent(): Agent {
    const fixieUrl = getFixieUrl();

    if (!fixieUrl) {
        throw new Error("FIXIE_URL is required for Cashfree requests");
    }

    if (!validateFixieUrl(fixieUrl)) {
        const now = Date.now();
        if (now - lastProxyCheck > PROXY_CHECK_INTERVAL) {
            console.error(
                "[Fixie Proxy] Invalid FIXIE_URL format. Expected: http(s)://user:pass@host:port"
            );
            lastProxyCheck = now;
        }
        proxyAgentError = new Error("Invalid FIXIE_URL format");
        throw proxyAgentError;
    }

    if (proxyAgent && !proxyAgentError) {
        return proxyAgent;
    }

    const now = Date.now();
    if (proxyAgentError && now - lastProxyCheck < PROXY_CHECK_INTERVAL) {
        throw proxyAgentError;
    }

    try {
        const agentOptions = {
            timeout: 10000,
            keepAlive: true,
        };
        proxyAgent = new HttpsProxyAgent(fixieUrl, agentOptions);

        proxyAgentError = null;
        lastProxyCheck = now;

        if (process.env.NODE_ENV === "development") {
            console.warn("[Fixie Proxy] Proxy agent created successfully");
        }

        return proxyAgent;
    } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        proxyAgentError = err;
        lastProxyCheck = now;

        console.error("[Fixie Proxy] Failed to create proxy agent:", err.message);

        throw err;
    }
}
