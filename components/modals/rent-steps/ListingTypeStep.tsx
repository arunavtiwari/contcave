"use client";

import { useId } from "react";
import { IoCheckmarkCircle } from "react-icons/io5";

import RadioGroup from "@/components/ui/RadioGroup";
import { cn } from "@/lib/utils";

type ListingType = "STANDARD" | "CURATED";

interface ListingTypeStepProps {
    listingType: ListingType;
    setCustomValue: (id: string, value: unknown) => void;
}

const OPTIONS = [
    {
        value: "STANDARD" as const,
        label: "Standard listing",
        badge: "Full onboarding",
        description: "Direct bookings, live availability calendar, full pricing, and a green Verified badge after admin review. Best if you're ready to take bookings right away.",
        features: ["Direct booking with payments", "Verified badge after review", "Full pricing & calendar"],
    },
    {
        value: "CURATED" as const,
        label: "Curated listing",
        badge: "Quick publish",
        description: "Get listed faster with minimal info. Brands can discover you and enquire via WhatsApp. No booking system required. You can upgrade to Standard anytime.",
        features: ["WhatsApp enquiry CTA", "No pricing or calendar required", "Amber Curated badge"],
    },
];

type Option = (typeof OPTIONS)[number];

const TONE = {
    STANDARD: { selected: "data-[state=checked]:border-success data-[state=checked]:bg-success/5", badge: "bg-success/10 text-success-text", accent: "text-success-text", dot: "border-success bg-success" },
    CURATED: { selected: "data-[state=checked]:border-warning data-[state=checked]:bg-warning/5", badge: "bg-warning/10 text-warning-text", accent: "text-warning-text", dot: "border-warning bg-warning" },
} as const;

function ListingTypeOption({ option, selected }: { option: Option; selected: boolean }) {
    const tone = TONE[option.value];
    return (
        <span className="flex w-full items-start justify-between gap-3">
            <span className="flex-1">
                <span className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-sm text-foreground">{option.label}</span>
                    <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", tone.badge)}>{option.badge}</span>
                </span>
                <span className="block text-xs text-muted-foreground leading-relaxed mb-2">{option.description}</span>
                <span className="flex flex-col gap-1">
                    {option.features.map((feature) => (
                        <span key={feature} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <IoCheckmarkCircle aria-hidden="true" size={13} className={selected ? tone.accent : "text-muted-foreground/40"} />
                            {feature}
                        </span>
                    ))}
                </span>
            </span>
            <span className={cn("w-5 h-5 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center", selected ? tone.dot : "border-border")}>
                {selected && <span className="w-2 h-2 rounded-full bg-white" />}
            </span>
        </span>
    );
}

export default function ListingTypeStep({ listingType, setCustomValue }: ListingTypeStepProps) {
    const headingId = useId();
    return (
        <div className="space-y-4">
            <div>
                <h2 id={headingId} className="text-lg font-semibold text-foreground mb-1">How would you like to list?</h2>
                <p className="text-sm text-muted-foreground">You can always change this later from your property settings.</p>
            </div>
            <RadioGroup
                layout="tiles"
                aria-labelledby={headingId}
                options={OPTIONS}
                value={listingType}
                onChange={(value: ListingType) => setCustomValue("listingType", value)}
                className="gap-3"
                itemClassName={(option, selected) =>
                    cn("border-2 p-4", selected ? TONE[option.value].selected : "bg-background hover:border-foreground/30 hover:bg-background")
                }
                renderOption={(option, selected) => <ListingTypeOption option={option} selected={selected} />}
            />
        </div>
    );
}
