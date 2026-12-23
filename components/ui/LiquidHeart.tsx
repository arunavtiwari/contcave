import { type CSSProperties, useId } from "react";

import { cn } from "@/lib/utils";

const HEART = "M12 20.6C5.4 16.1 2.6 12.6 2.6 8.9A5.1 5.1 0 0 1 12 6.2a5.1 5.1 0 0 1 9.4 2.7c0 3.7-2.8 7.2-9.4 11.7Z";
const WAVE = "M-24 2Q-21 0-18 2T-12 2T-6 2T0 2T6 2T12 2T18 2T24 2V28H-24Z";
const DROPS = [
    { x: -10, y: -8, r: 1.3 },
    { x: -4, y: -13, r: 0.9 },
    { x: 5, y: -13, r: 1.2 },
    { x: 11, y: -7, r: 0.9 },
];

type Props = {
    filled: boolean;
    moving: boolean;
    className?: string;
};

export default function LiquidHeart({ filled, moving, className }: Props) {
    const clipId = useId();

    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className={cn("size-7 shrink-0 overflow-visible transition-[scale] duration-160 ease-out in-[button:active]:scale-86", className)}
        >
            <clipPath id={clipId}>
                <path d={HEART} />
            </clipPath>
            <path d={HEART} className="fill-neutral-500/70" />
            <g clipPath={`url(#${clipId})`}>
                <g className={cn("transition-[translate] duration-750 ease-[cubic-bezier(.35,0,.25,1)]", filled ? "-translate-y-px" : "translate-y-[22px]")}>
                    <path d={WAVE} className={cn("fill-rose-500", moving && (filled ? "animate-heart-pour" : "animate-heart-drain"))} />
                </g>
            </g>
            <path d={HEART} strokeWidth={1.7} strokeLinejoin="round" className="fill-none stroke-white" />
            {DROPS.map(({ x, y, r }) => (
                <circle
                    key={x}
                    cx="12"
                    cy="10"
                    r={r}
                    className={cn("fill-rose-500 opacity-0", moving && filled && "animate-heart-drop")}
                    style={{ "--drop-x": `${x}px`, "--drop-y": `${y}px` } as CSSProperties}
                />
            ))}
        </svg>
    );
}
