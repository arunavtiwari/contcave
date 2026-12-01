"use client";

import { GradientBand } from "@/components/brand/ColorHero";
import Button from "@/components/ui/Button";

const AboutCTA = () => (
    <GradientBand
        title="Join the first wave"
        subtitle="Help make India's creative spaces accessible, celebrated and sustainable."
    >
        <Button
            label="Get involved"
            href="https://docs.google.com/forms/d/e/1FAIpQLSdYngGwgLaHCYcejKqCvwsdhxykFbr2UxxCHdXusQrXDaubWA/viewform"
            target="_blank"
            size="lg"
            rounded
            fit
            className="bg-white text-neutral-950 hover:bg-white/90"
        />
    </GradientBand>
);

export default AboutCTA;
