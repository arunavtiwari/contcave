"use client";

import { motion, useReducedMotion } from "framer-motion";
import { FiArrowRight, FiCamera,FiCoffee, FiFilm, FiHome, FiMic, FiSun } from "react-icons/fi";

import ColorHero, { RotatingWord } from "@/components/brand/ColorHero";
import Button from "@/components/ui/Button";

const SPACES = [
    { icon: FiCamera, label: "Studios" },
    { icon: FiMic, label: "Podcast rooms" },
    { icon: FiCoffee, label: "Cafés" },
    { icon: FiSun, label: "Rooftops" },
    { icon: FiFilm, label: "Film sets" },
    { icon: FiHome, label: "Homes" },
];

/** Space types drifting in a grid: every corner can be a canvas. */
function SpaceTiles() {
    const reduceMotion = useReducedMotion();
    return (
        <div aria-hidden="true" className="mx-auto grid w-full max-w-sm grid-cols-3 gap-3">
            {SPACES.map((space, i) => (
                <motion.div
                    key={space.label}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={reduceMotion ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: [0, i % 2 ? -8 : 8, 0] }}
                    transition={{
                        opacity: { delay: 0.2 + i * 0.08 },
                        scale: { delay: 0.2 + i * 0.08 },
                        y: { duration: 5 + i, repeat: Infinity, ease: "easeInOut" },
                    }}
                    className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/10 backdrop-blur-md"
                >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white">
                        <space.icon size={18} />
                    </span>
                    <span className="text-center text-[11px] font-medium text-white/80">{space.label}</span>
                </motion.div>
            ))}
        </div>
    );
}

const AboutHero = () => (
    <ColorHero
        eyebrow="Our story"
        title={
            <>
                Every corner can host a <RotatingWord words={["photo shoot", "podcast", "reel", "short film", "workshop"]} />
            </>
        }
        subtitle="ContCave makes India's creative spaces easy to find, book and use."
        aside={<SpaceTiles />}
        image="/images/blogs/studio.png"
    >
        <div className="flex flex-wrap items-center gap-3">
            <Button
                label="Explore studios"
                href="/studios"
                size="lg"
                rounded
                fit
                className="bg-white text-neutral-950 hover:bg-white/90"
            />
            <a
                href="#story"
                className="group flex items-center gap-1.5 rounded-full px-4 py-3 text-sm font-semibold text-white/80 transition hover:text-white"
            >
                Why we exist
                <FiArrowRight aria-hidden="true" className="transition group-hover:translate-x-1" />
            </a>
        </div>
    </ColorHero>
);

export default AboutHero;
