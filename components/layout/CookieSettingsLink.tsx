"use client";

import { useConsent } from "@/components/providers/ConsentProvider";
import Button from "@/components/ui/Button";

export default function CookieSettingsLink() {
  const { openPreferences } = useConsent();

  return <Button variant="link" tone="muted" label="Cookie settings" onClick={openPreferences} className="self-center md:self-start" />;
}
