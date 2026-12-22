"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { LuCookie, LuSettings } from "react-icons/lu";

import { useConsent } from "@/components/providers/ConsentProvider";
import Button from "@/components/ui/Button";
import Switch from "@/components/ui/Switch";
import { CONSENT_COOKIE_NAME } from "@/lib/consent";

const CONSENT_TYPES = [
    { type: "necessary", label: "Strictly necessary", description: "Required for technical site operation." },
    { type: "analytics", label: "Analytics", description: "Help us optimize the user experience." },
    { type: "marketing", label: "Marketing", description: "Personalized content and advertising." },
] as const;

const CookieConsentBanner = () => {
    const { consent, isInitialized, updateConsent, acceptAll, isPreferencesOpen, closePreferences } = useConsent();
    const [isVisible, setIsVisible] = useState(false);
    const [isManaging, setIsManaging] = useState(false);
    const [tempConsent, setTempConsent] = useState(consent);
    const panelRef = useRef<HTMLDivElement>(null);
    const [focusRequest, setFocusRequest] = useState(0);

    useEffect(() => {
        if (isInitialized) {
            const hasConsent = document.cookie.includes(CONSENT_COOKIE_NAME);
            if (!hasConsent) {
                const timer = setTimeout(() => setIsVisible(true), 2000);
                return () => clearTimeout(timer);
            }
        }
    }, [isInitialized]);

    useEffect(() => {
        setTempConsent(consent);
    }, [consent]);

    useEffect(() => {
        if (isPreferencesOpen) {
            setIsManaging(true);
            setIsVisible(true);
            setFocusRequest((request) => request + 1);
        }
    }, [isPreferencesOpen]);

    useEffect(() => {
        if (focusRequest) panelRef.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    }, [focusRequest]);

    const showManage = (managing: boolean) => {
        setIsManaging(managing);
        setFocusRequest((request) => request + 1);
    };

    if (!isInitialized) return null;

    const handleSaveSettings = () => {
        updateConsent(tempConsent);
        setIsVisible(false);
        setIsManaging(false);
        closePreferences();
    };

    const handleAcceptAll = () => {
        acceptAll();
        setIsVisible(false);
        closePreferences();
    };

    return (
            <AnimatePresence>
            {isVisible && (
                <motion.div
                    initial={{ y: 100, opacity: 0, scale: 0.95 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    exit={{ y: 100, opacity: 0, scale: 0.95 }}
                    transition={{ type: "spring", damping: 25, stiffness: 200 }}
                    className="fixed bottom-[calc(var(--bottom-bar-h)+1rem)] left-4 right-20 z-9999 md:bottom-6 md:left-6 md:right-auto md:max-w-sm"
                    role="dialog"
                    aria-label="Cookie preferences"
                >
                    <div ref={panelRef} className="relative overflow-hidden rounded-2xl border border-border bg-background p-4">
                        <div className="relative z-10">
                            {!isManaging ? (
                                <>
                                    <div className="mb-1.5 flex items-center gap-2">
                                        <LuCookie size={18} className="shrink-0 text-foreground" aria-hidden="true" />
                                        <p className="text-sm font-semibold text-foreground">Cookie preferences</p>
                                    </div>
                                    <div className="mb-3">
                                        <p className="text-xs leading-relaxed text-foreground">
                                            We use cookies to run the site, understand traffic and measure our ads. Choose what you&apos;re happy with.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Button label="Accept all" size="sm" onClick={handleAcceptAll} />
                                        <Button
                                            label="Manage"
                                            size="sm"
                                            variant="outline"
                                            icon={LuSettings}
                                            onClick={() => showManage(true)}
                                        />
                                    </div>
                                </>
                            ) : (
                                <motion.div
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    className="space-y-4"
                                >
                                    <div className="flex flex-col gap-4">
                                        {CONSENT_TYPES.map(({ type, label, description }) => (
                                            <Switch
                                                key={type}
                                                id={`consent-${type}`}
                                                label={label}
                                                description={description}
                                                variant="horizontal"
                                                childWidth="auto"
                                                labelWidth="sm:flex-1"
                                                size="sm"
                                                checked={type === "necessary" || tempConsent[type]}
                                                disabled={type === "necessary"}
                                                onChange={(checked) => setTempConsent((prev) => ({ ...prev, [type]: checked }))}
                                            />
                                        ))}
                                    </div>
                                    <div className="flex gap-3 pt-4">
                                        <Button
                                            label="Save preferences"
                                            onClick={handleSaveSettings}
                                        />
                                        <Button
                                            label="Back"
                                            variant="outline"
                                            onClick={() => showManage(false)}
                                        />
                                    </div>
                                </motion.div>
                            )}
                        </div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default CookieConsentBanner;
