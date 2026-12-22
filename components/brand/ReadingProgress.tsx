"use client";

import { motion, useScroll, useSpring } from "framer-motion";
import type { RefObject } from "react";

export default function ReadingProgress({ targetRef }: { targetRef: RefObject<HTMLElement | null> }) {
    const { scrollYProgress } = useScroll({ target: targetRef, offset: ["start start", "end end"] });
    const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.3 });

    return (
        <motion.div
            aria-hidden="true"
            className="fixed inset-x-0 top-0 z-70 h-0.5 origin-left bg-foreground"
            style={{ scaleX: progress }}
        />
    );
}
