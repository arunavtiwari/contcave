"use client";
import React, { useCallback, useState } from "react";
import {
    FaInstagram,
    FaWhatsapp
} from "react-icons/fa";
import {
    MdContentCopy,
    MdMessage,
    MdShare
} from "react-icons/md";
import { toast } from "sonner";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import { cn } from "@/lib/utils";
import { SafeUser } from "@/types/user";

interface Props {
    profile: SafeUser | null;
    baseUrl: string;
}

const StepList = ({ steps, className }: { steps: string[]; className?: string }) => (
    <ol className={cn("text-muted-foreground", className)}>
        {steps.map((step, index) => (
            <li key={step} className="flex items-center gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background">
                    {index + 1}
                </span>
                <span className="font-medium">{step}</span>
            </li>
        ))}
    </ol>
);

const ShareAndRefer: React.FC<Props> = ({ profile, baseUrl }) => {
    const [copied, setCopied] = useState(false);
    const [isSharing, setIsSharing] = useState(false);

    const generateReferralCode = useCallback((user: SafeUser | null): string => {
        if (!user) return "";
        const base = user.email || user.id;
        const hash = btoa(String.fromCharCode(...new TextEncoder().encode(base))).replace(/[^a-zA-Z0-9]/g, "");
        return hash.slice(0, 8).toUpperCase();
    }, []);

    const referralCode = generateReferralCode(profile);
    const referralLink = `${baseUrl}/signup?ref=${referralCode}`;

    const handleCopy = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(referralLink);
            setCopied(true);
            toast.success("Referral link copied to clipboard!", {
                position: "top-center",

            });
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error("Failed to copy text: ", err);
            toast.error("Failed to copy link. Please try again.", {
                position: "top-center",
            });
        }
    }, [referralLink]);

    const handleNativeShare = useCallback(async () => {
        if (!navigator.share) {
            handleCopy();
            return;
        }

        setIsSharing(true);
        try {
            await navigator.share({
                title: "Join ContCave and Get Rewards!",
                text: "Join me on ContCave using my referral link and we both get rewards!",
                url: referralLink,
            });
            toast.success("Link shared successfully!", {
                position: "top-center",
            });
        } catch (err) {
            if (err instanceof Error && err.name !== 'AbortError') {
                console.error("Error sharing:", err);
                toast.error("Failed to share. Link copied instead!", {
                    position: "top-center",
                });
                handleCopy();
            }
        } finally {
            setIsSharing(false);
        }
    }, [referralLink, handleCopy]);

    const handleSocialShare = useCallback((platform: string) => {
        const text = encodeURIComponent("Join me on ContCave using my referral link and we both get rewards!");
        const url = encodeURIComponent(referralLink);

        let shareUrl = "";

        switch (platform) {
            case "whatsapp":
                shareUrl = `https://wa.me/?text=${text}%20${url}`;
                break;
            case "instagram":
                handleCopy();
                toast.info("Link copied! Paste it in your Instagram story or bio.", {
                    position: "top-center",
                });
                return;
            case "messages":
                shareUrl = `sms:?&body=${text}%20${url}`;
                break;
            default:
                return;
        }

        window.open(shareUrl, "_blank", "noopener,noreferrer");
    }, [referralLink, handleCopy]);

    return (
        <div className="flex flex-col w-full gap-8">
            <Heading
                title="Share with friends and earn rewards"
                subtitle="Refer your friends to ContCave and both of you can earn rewards"
            />

            <div className="bg-muted/30 rounded-2xl p-6 border border-foreground/20">
                <Heading title="How it works" variant="h5" className="mb-6" />
                <StepList
                    className="space-y-4"
                    steps={[
                        "Share your unique referral link or code with friends.",
                        "When someone signs up and books their first space using your referral link, you both earn rewards!",
                    ]}
                />
            </div>

            <div className="bg-background rounded-2xl border border-border p-6 ">
                <Heading title="Your referral link" variant="h5" className="mb-4" />

                <div className="space-y-4">
                    <div className="bg-muted/30 rounded-lg p-4 border border-border">
                        <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                                <p className="text-sm text-muted-foreground mb-1">Referral code</p>
                                <p className="text-lg font-semibold text-foreground truncate">
                                    {referralCode}
                                </p>
                            </div>
                            <Button
                                label={copied ? "Copied!" : "Copy"}
                                onClick={handleCopy}
                                disabled={copied}
                                icon={copied ? undefined : MdContentCopy}
                                fit
                            />
                        </div>
                    </div>

                    <div className="bg-muted/30 rounded-lg p-4 border border-border">
                        <div className="flex items-center justify-between gap-4">
                            <div className="flex-1 min-w-0">
                                <p className="text-sm text-muted-foreground mb-1">Referral link</p>
                                <p className="text-sm text-muted-foreground truncate">
                                    {referralLink}
                                </p>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    onClick={handleCopy}
                                    variant="outline"
                                    disabled={copied}
                                    icon={MdContentCopy}
                                    aria-label="Copy referral link"
                                    size="sm"
                                    fit
                                />
                                <Button
                                    onClick={handleNativeShare}
                                    variant="success"
                                    disabled={isSharing}
                                    icon={MdShare}
                                    aria-label="Share referral link"
                                    size="sm"
                                    fit
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-6 pt-6 border-t border-border">
                    <div className="flex items-center justify-between flex-wrap gap-4">
                        <p className="text-lg font-medium text-foreground">
                            Copy and share it with your friends now!
                        </p>
                        <div className="flex items-center gap-3">
                            <Button
                                onClick={() => handleSocialShare("messages")}
                                variant="ghost"
                                icon={MdMessage}
                                aria-label="Share by message"
                                rounded
                                size="lg"
                                className="bg-foreground/10 hover:bg-foreground/20"
                            />
                            <Button
                                onClick={() => handleSocialShare("instagram")}
                                variant="ghost"
                                icon={FaInstagram}
                                aria-label="Share on Instagram"
                                rounded
                                size="lg"
                                className="bg-pink-500/10 hover:bg-pink-500/20 text-pink-600!"
                            />
                            <Button
                                onClick={() => handleSocialShare("whatsapp")}
                                variant="ghost"
                                icon={FaWhatsapp}
                                aria-label="Share on WhatsApp"
                                rounded
                                size="lg"
                                className="bg-success/10 hover:bg-success/20 text-success-text!"
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div className="border-t border-border"></div>

            <div className="bg-info/5 rounded-2xl p-6 border border-info/20 flex flex-col gap-6">
                <Heading title="Promote and earn" variant="h4" subtitle="If you're an influencer or content creator with a following, you can promote ContCave while shooting at our properties and earn benefits/discounts." />

                <div className="grid md:grid-cols-2 gap-6">
                    <div className="bg-background rounded-2xl p-6 border border-border flex flex-col gap-4">
                        <Heading title="How it works" variant="h5" />
                        <StepList
                            className="space-y-3 text-sm"
                            steps={[
                                "Shoot content at one of our featured properties and tag us in your posts or videos.",
                                "Share your content with your audience and mention your experience with us.",
                                "Contact us with links to your posts or videos to claim your rewards!",
                            ]}
                        />
                    </div>

                    <div className="bg-background rounded-2xl p-6 border border-border flex flex-col gap-4">
                        <Heading title="Benefits for influencers" variant="h5" className="mb-4" />
                        <ul className="list-disc marker:text-success pl-5 space-y-3 text-sm text-muted-foreground leading-6 font-medium">
                            <li>Exclusive discounts on future bookings.</li>
                            <li>Featured promotion on our platform and social media channels.</li>
                            <li>Potential collaboration opportunities.</li>
                        </ul>
                    </div>
                </div>

                <div className="mt-2 pt-2 border-t border-info/20 flex items-center justify-between flex-wrap gap-4">
                    <Heading
                        title="Follow and tag us now!"
                        variant="h5"
                    />
                    <div className="flex items-center gap-3">
                        <Button
                            href="https://instagram.com/contcave"
                            target="_blank"
                            icon={FaInstagram}
                            aria-label="ContCave on Instagram"
                            rounded
                            size="lg"
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ShareAndRefer;

