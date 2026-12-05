"use client";

import { motion } from "framer-motion";
import { IoBusinessOutline, IoHeartOutline, IoPeopleOutline } from "react-icons/io5";

import { DetailLabel } from "@/components/ui/DetailList";


const VALUES = [
    { icon: IoBusinessOutline, title: "Space utilisation", body: "No creative space should go to waste." },
    { icon: IoHeartOutline, title: "Human creativity", body: "Tech evolves. Human creativity is timeless." },
    { icon: IoPeopleOutline, title: "Community first", body: "Creators sharing spaces and growing together." },
];

const AboutValues = () => (
    <section className="flex flex-col gap-10">
        <div className="flex flex-col items-center gap-3 text-center">
            <DetailLabel>Our values</DetailLabel>
            <h2 className="text-[clamp(1.8rem,3.5vw,2.5rem)] font-bold tracking-tight">What we stand for</h2>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
            {VALUES.map((value, i) => {
                return (
                    <motion.div
                        key={value.title}
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: i * 0.1 }}
                        whileHover={{ y: -6 }}
                        className="group relative overflow-hidden rounded-3xl bg-muted/60 border border-transparent p-7 transition hover:border-border"
                    >
                        <span
                            aria-hidden="true"
                            className="absolute -right-10 -top-10 size-32 rounded-full bg-foreground/5 transition-transform duration-500 group-hover:scale-150"
                        />
                        <span className="relative flex size-12 items-center justify-center rounded-2xl bg-foreground text-background">
                            <value.icon size={22} aria-hidden="true" />
                        </span>
                        <h3 className="relative mt-6 text-lg font-bold text-foreground">{value.title}</h3>
                        <p className="relative mt-1 text-sm text-muted-foreground">{value.body}</p>
                    </motion.div>
                );
            })}
        </div>
    </section>
);

export default AboutValues;
