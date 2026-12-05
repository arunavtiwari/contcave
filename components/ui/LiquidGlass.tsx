"use client";

import { type CSSProperties, Fragment, type HTMLAttributes, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { buildLensMaps, canBackdropRefract, type LensMaps } from "@/components/ui/liquidGlassMaps";
import { cn } from "@/lib/utils";

const LENS = { scale: 46, depth: 40, curvature: 2.2, chroma: 0.1, edge: 0.7, specAngle: 135, blur: 8 };

const CHANNELS = [
    "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
    "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
    "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0",
];

type Built = LensMaps & { id: string; refract: boolean };

export default function LiquidGlass({ className, style, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
    const ref = useRef<HTMLDivElement>(null);
    const baseId = `lg${useId().replace(/[^\w-]/g, "")}`;
    const [built, setBuilt] = useState<Built | null>(null);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const refract = canBackdropRefract();
        let frame = 0;
        let version = 0;
        const build = () => {
            frame = 0;
            const { offsetWidth: w, offsetHeight: h } = el;
            if (!w || !h) return;
            const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
            const maps = buildLensMaps(w, h, radius, {
                depth: Math.min(LENS.depth, w / 2, h / 2),
                curvature: LENS.curvature,
                specAngle: LENS.specAngle,
                edge: LENS.edge,
            });
            version += 1;
            setBuilt({ ...maps, id: `${baseId}-${version}`, refract });
        };
        const observer = new ResizeObserver(() => {
            if (!frame) frame = requestAnimationFrame(build);
        });
        observer.observe(el);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    }, [baseId]);

    const refracting = !!built?.refract;
    const vars = (refracting ? { "--lg-filter": `url(#${built.id})` } : {}) as CSSProperties;

    return (
        <div
            ref={ref}
            className={cn("liquid-glass", className)}
            data-refract={refracting ? "" : undefined}
            style={{ ...vars, ...style }}
            {...rest}
        >
            {built && <div aria-hidden="true" className="liquid-glass-spec" style={{ backgroundImage: `url(${built.spec})` }} />}
            {children}
            {refracting &&
                createPortal(
                    <svg aria-hidden="true" focusable="false" width="0" height="0" className="fixed size-0 overflow-hidden pointer-events-none">
                        <filter
                            id={built.id}
                            x="0"
                            y="0"
                            width={built.width}
                            height={built.height}
                            filterUnits="userSpaceOnUse"
                            primitiveUnits="userSpaceOnUse"
                            colorInterpolationFilters="sRGB"
                        >
                            <feGaussianBlur in="SourceGraphic" stdDeviation={LENS.blur} edgeMode="duplicate" result="blurred" />
                            <feColorMatrix in="blurred" type="saturate" values="1.9" result="src" />
                            <feImage href={built.map} x="0" y="0" width={built.width} height={built.height} preserveAspectRatio="none" result="map" />
                            {CHANNELS.map((values, channel) => (
                                <Fragment key={values}>
                                    <feDisplacementMap
                                        in="src"
                                        in2="map"
                                        scale={2 * LENS.scale * [1 + LENS.chroma, 1, 1 - LENS.chroma][channel]}
                                        xChannelSelector="R"
                                        yChannelSelector="G"
                                        result={`d${channel}`}
                                    />
                                    <feColorMatrix in={`d${channel}`} type="matrix" values={values} result={`c${channel}`} />
                                </Fragment>
                            ))}
                            <feBlend in="c0" in2="c1" mode="screen" result="rg" />
                            <feBlend in="rg" in2="c2" mode="screen" />
                        </filter>
                    </svg>,
                    document.body
                )}
        </div>
    );
}
