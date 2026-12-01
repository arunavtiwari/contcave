"use client";

import { motion } from "framer-motion";
import { FiCompass, FiHeart, FiZap } from "react-icons/fi";


const POINTS = [
    { icon: FiCompass, title: "Discoverable", body: "Find the right space in minutes, not days." },
    { icon: FiZap, title: "Accessible", body: "Book and pay online, at fair, clear prices." },
    { icon: FiHeart, title: "Celebrated", body: "Give every space a chance to tell a story." },
];

const AboutStory = () => (
    <section id="story" className="scroll-mt-24 grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="flex flex-col gap-5"
        >
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Why ContCave</p>
            <blockquote className="text-balance text-[clamp(1.6rem,3.2vw,2.4rem)] font-bold leading-tight tracking-tight">
                No creative idea should go unmade because the{" "}
                <span className="underline decoration-emerald-500 decoration-[3px] underline-offset-[0.15em]">
                    right space
                </span>{" "}
                was out of reach.
            </blockquote>
            <p className="text-muted-foreground">
                A product of <strong className="font-semibold text-foreground">Arkanet Ventures LLP</strong>, built to
                sustain, drive and grow human art.
            </p>
        </motion.div>

        <ul className="flex flex-col gap-3">
            {POINTS.map((point, i) => {
                return (
                    <motion.li
                        key={point.title}
                        initial={{ opacity: 0, x: 24 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.1 + i * 0.12 }}
                        className={`group flex items-center gap-4 rounded-2xl p-4 ring-1 ring-transparent transition hover:-translate-y-0.5 hover:shadow-md hover:ring-black/5 bg-muted/60`}
                    >
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition group-hover:scale-110">
                            <point.icon size={18} aria-hidden="true" />
                        </span>
                        <span className="flex flex-col">
                            <span className="font-semibold text-foreground">{point.title}</span>
                            <span className="text-sm text-muted-foreground">{point.body}</span>
                        </span>
                    </motion.li>
                );
            })}
        </ul>
    </section>
);

export default AboutStory;
