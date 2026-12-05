"use client";

import { motion } from "framer-motion";

import { DetailLabel } from "@/components/ui/DetailList";


const MILESTONES = [
    { year: "2024", title: "The spark", body: "Creators couldn't find affordable spaces to shoot." },
    { year: "2025", title: "The launch", body: "ContCave turns creative corners into bookable canvases." },
    { year: "Next", title: "The ecosystem", body: "A community where shared spaces keep art growing." },
];

const AboutVision = () => (
    <section className="flex flex-col gap-12">
        <div className="flex flex-col items-center gap-3 text-center">
            <DetailLabel>The roadmap</DetailLabel>
            <h2 className="text-[clamp(1.8rem,3.5vw,2.5rem)] font-bold tracking-tight">Where we&apos;re headed</h2>
        </div>

        <ol className="relative grid gap-8 md:grid-cols-3">
            <motion.span
                aria-hidden="true"
                className="absolute left-[16%] right-[16%] top-7 hidden h-px origin-left bg-foreground/25 md:block"
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 1.2, ease: "easeOut" }}
            />
            {MILESTONES.map((item, i) => (
                <motion.li
                    key={item.year}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.6 }}
                    transition={{ delay: 0.2 + i * 0.3 }}
                    className="relative flex flex-col items-center gap-2 text-center"
                >
                    <span
                        className="flex h-14 min-w-14 items-center justify-center rounded-full bg-foreground px-3 text-sm font-bold text-background outline-8 outline-muted"
                    >
                        {item.year}
                    </span>
                    <p className="mt-2 font-semibold text-foreground">{item.title}</p>
                    <p className="max-w-xs text-sm text-muted-foreground">{item.body}</p>
                </motion.li>
            ))}
        </ol>
    </section>
);

export default AboutVision;
