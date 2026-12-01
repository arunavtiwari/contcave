"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import type { IconType } from "react-icons";
import {
  FiArrowRight,
  FiArrowUpRight,
  FiBookOpen,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiCreditCard,
  FiEye,
  FiFileText,
  FiPlayCircle,
  FiTrendingUp,
  FiUsers,
  FiZap,
} from "react-icons/fi";

import { ColorBackdrop, GradientBand, LiveBadge, RotatingWord, useCycle } from "@/components/brand/ColorHero";
import BrandStrip from "@/components/landing/BrandStrip";
import ListSpaceButton from "@/components/landing/ListSpaceButton";
import Container from "@/components/layout/Container";
import { STUDIO_OWNER_GUIDE_URL } from "@/lib/studioOwnerGuide";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/user";

type Props = { role: UserRole | null; videoUrl?: string };

type Benefit = {
  icon: IconType;
  title: string;
  point: string;
  comingSoon?: boolean;
};

const BENEFITS: Benefit[] = [
  {
    icon: FiEye,
    title: "More visibility, zero cost",
    point: "Free to list. Commission only on confirmed bookings.",
  },
  {
    icon: FiCreditCard,
    title: "Managed payments & bookings",
    point: "Guests pay online. Invoices are automatic.",
  },
  {
    icon: FiCalendar,
    title: "Calendar management",
    point: "Block dates or sync Google Calendar. No double bookings.",
  },
  {
    icon: FiClock,
    title: "Payouts after every booking",
    point: "Not monthly. In your bank within T+2 days.",
  },
  {
    icon: FiTrendingUp,
    title: "Fill your idle hours",
    point: "Weekday slots, podcasts, product shoots, workshops.",
  },
  {
    icon: FiCheckCircle,
    title: "End-to-end management",
    point: "Enquiry to review: confirmations, reminders, support.",
  },
  {
    icon: FiUsers,
    title: "Built-in CRM",
    point: "Every client and past shoot, in one place.",
    comingSoon: true,
  },
];

const SPACE_WORDS = ["photo studio", "podcast room", "video set", "event space", "rooftop"];

const STEPS = [
  { title: "Add your space", point: "Photos, sets, hours, prices. ~10 min." },
  { title: "We review it", point: "Quick check, a visit if needed." },
  { title: "Get booked & paid", point: "Paid after every booking." },
];

const GUIDE_TOPICS = ["Getting started", "Pricing & packages", "Payouts", "Calendar sync", "Bookings & cancellations"];

/** Illustrative activity in the hero; not real bookings. */
const HERO_PINGS = [
  { icon: FiZap, label: "New booking request" },
  { icon: FiCreditCard, label: "Payment received" },
  { icon: FiCalendar, label: "Calendar synced" },
];

const BENEFIT_CYCLE_MS = 3500;

/** A YouTube or Vimeo link plays in an embed; anything else is treated as a video file. */
function embedUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${parsed.pathname.slice(1)}`;
    if (host.endsWith("youtube.com")) {
      const id = parsed.searchParams.get("v") ?? parsed.pathname.split("/").filter(Boolean).pop();
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "vimeo.com") return `https://player.vimeo.com/video/${parsed.pathname.slice(1)}`;
    return null;
  } catch {
    return null;
  }
}

function Hero({ role }: { role: UserRole | null }) {
  const reduceMotion = useReducedMotion();
  const [pingIndex] = useCycle(HERO_PINGS.length, 2600, Boolean(reduceMotion));
  const ping = HERO_PINGS[pingIndex];

  return (
    <section className="relative overflow-hidden bg-neutral-950 text-white">
      <ColorBackdrop />

      <Container>
        <div className="relative grid gap-12 py-16 md:py-24 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="flex flex-col gap-6">
            <LiveBadge>For studio owners</LiveBadge>

            <h1 className="text-[clamp(2.2rem,5.5vw,3.8rem)] font-semibold leading-[1.05] tracking-tight">
              Turn your{" "}
              <RotatingWord words={SPACE_WORDS} />
              <br />
              into steady bookings.
            </h1>

            <ul className="flex flex-wrap gap-2 text-sm">
              {["₹0 to list", "Paid T+2", "Fully managed"].map((chip) => (
                <li key={chip} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-medium">
                  <FiCheck size={14} aria-hidden="true" className="text-emerald-300" />
                  {chip}
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3 [&_button]:bg-white [&_button]:text-neutral-950 [&_button:hover]:bg-white/90">
              <ListSpaceButton role={role} />
              <a
                href="#benefits"
                className="group flex items-center gap-1.5 rounded-full px-4 py-3 text-sm font-semibold text-white/80 transition hover:text-white"
              >
                See how it works
                <FiArrowRight aria-hidden="true" className="transition group-hover:translate-x-1" />
              </a>
            </div>
          </div>

          {/* A booking card with a cycling notification, to show the platform working. */}
          <div aria-hidden="true" className="relative mx-auto w-full max-w-sm">
            <motion.div
              className="rounded-3xl border border-white/10 bg-white/10 p-5 shadow-2xl backdrop-blur-md"
              animate={reduceMotion ? undefined : { y: [0, -8, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            >
              <div className="mb-4 flex items-center justify-between">
                <p className="text-sm font-semibold">This week</p>
                <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">Live</span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: 21 }, (_, i) => {
                  const booked = [1, 3, 4, 8, 10, 11, 12, 15, 17, 19].includes(i);
                  return (
                    <motion.span
                      key={i}
                      className={cn("aspect-square rounded-md", booked ? "bg-white/85" : "bg-white/10")}
                      initial={reduceMotion ? false : { opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: 0.3 + i * 0.03 }}
                    />
                  );
                })}
              </div>
            </motion.div>

            <div className="absolute -bottom-6 -left-4 right-8 sm:-left-10">
              <AnimatePresence mode="wait">
                <motion.div
                  key={ping.label}
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.96 }}
                  transition={{ duration: 0.35 }}
                  className="flex items-center gap-3 rounded-2xl bg-white p-3 text-neutral-900 shadow-xl"
                >
                  <span className={"flex size-9 shrink-0 items-center justify-center rounded-xl bg-neutral-950 text-white"}>
                    <ping.icon size={16} />
                  </span>
                  <p className="text-sm font-semibold">{ping.label}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

function VideoTour({ url }: { url?: string }) {
  if (!url) {
    return (
      <div className="group relative flex aspect-video w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-3xl bg-neutral-900 text-white">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle,rgba(255,255,255,0.07)_1px,transparent_1px)] bg-size-[20px_20px]" />
        <span className="relative flex size-16 items-center justify-center rounded-full bg-white/20 backdrop-blur transition group-hover:scale-110">
          <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-white/20" />
          <FiPlayCircle size={34} aria-hidden="true" />
        </span>
        <p className="relative text-sm font-semibold">Video tour coming soon</p>
      </div>
    );
  }
  const embed = embedUrl(url);
  return (
    <div className="aspect-video w-full overflow-hidden rounded-3xl bg-neutral-950 shadow-lg ring-1 ring-border">
      {embed ? (
        <iframe
          src={embed}
          title="How listing your studio on ContCave works"
          className="h-full w-full"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <video src={url} controls playsInline preload="metadata" className="h-full w-full object-contain">
          <track kind="captions" />
        </video>
      )}
    </div>
  );
}

function TourAndBenefits({ videoUrl }: { videoUrl?: string }) {
  const reduceMotion = useReducedMotion();
  const [interacted, setInteracted] = useState(false);
  const [active, setActive] = useCycle(BENEFITS.length, BENEFIT_CYCLE_MS, interacted || Boolean(reduceMotion));

  const pick = (index: number) => {
    setInteracted(true);
    setActive(index);
  };

  return (
    <section id="benefits" className="scroll-mt-24 py-16 md:py-24">
      <Container>
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="flex flex-col gap-5 lg:sticky lg:top-28 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">2-minute tour</p>
            <h2 className="text-[clamp(1.8rem,3.5vw,2.5rem)] font-bold leading-tight tracking-tight">
              See ContCave from the host&apos;s side.
            </h2>
            <VideoTour url={videoUrl} />
          </div>

          <div className="flex flex-col gap-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Why list with us</p>
            <ul className="flex flex-col gap-2.5" onMouseLeave={() => setInteracted(false)}>
              {BENEFITS.map((benefit, i) => {
                const isActive = i === active;
                return (
                  <li key={benefit.title}>
                    <button
                      type="button"
                      onClick={() => pick(i)}
                      onMouseEnter={() => pick(i)}
                      onFocus={() => pick(i)}
                      aria-expanded={isActive}
                      className={cn(
                        "relative flex w-full items-start gap-4 overflow-hidden rounded-2xl p-4 text-left transition-all duration-300",
                        isActive ? "bg-muted" : "hover:bg-muted/60"
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-300",
                          isActive ? "bg-foreground text-background" : "bg-muted text-foreground"
                        )}
                      >
                        <benefit.icon size={18} aria-hidden="true" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-2 font-semibold text-foreground">
                          {benefit.title}
                          {benefit.comingSoon && (
                            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Soon
                            </span>
                          )}
                        </span>
                        <AnimatePresence initial={false}>
                          {isActive && (
                            <motion.span
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.25 }}
                              className="overflow-hidden text-sm text-muted-foreground"
                            >
                              <span className="block pt-1">{benefit.point}</span>
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                      {/* Progress to the next benefit while auto-cycling. */}
                      {isActive && !interacted && !reduceMotion && (
                        <motion.span
                          aria-hidden="true"
                          className={"absolute bottom-0 left-0 h-0.5 bg-foreground/60"}
                          initial={{ width: 0 }}
                          animate={{ width: "100%" }}
                          transition={{ duration: BENEFIT_CYCLE_MS / 1000, ease: "linear" }}
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}

function Steps() {
  return (
    <section className="bg-muted/50 py-16 md:py-20">
      <Container>
        <div className="flex flex-col gap-10">
          <h2 className="text-center text-[clamp(1.8rem,3.5vw,2.5rem)] font-bold tracking-tight">Live in 3 steps</h2>
          <ol className="relative grid gap-6 md:grid-cols-3">
            <motion.span
              aria-hidden="true"
              className="absolute left-[16%] right-[16%] top-6 hidden h-px origin-left bg-foreground/25 md:block"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 0.6 }}
              transition={{ duration: 1.2, ease: "easeOut" }}
            />
            {STEPS.map((step, i) => (
              <motion.li
                key={step.title}
                className="relative flex flex-col items-center gap-3 text-center"
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ delay: 0.2 + i * 0.3 }}
              >
                <span className={"flex size-12 items-center justify-center rounded-full bg-foreground text-lg font-bold text-background ring-8 ring-muted"}>
                  {i + 1}
                </span>
                <p className="font-semibold text-foreground">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.point}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  );
}

function OwnerGuide() {
  return (
    <section className="py-16 md:py-24">
      <Container>
        <a
          href={STUDIO_OWNER_GUIDE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="group grid items-center gap-10 overflow-hidden rounded-3xl bg-muted/60 p-6 ring-1 ring-border transition hover:shadow-lg md:grid-cols-2 md:p-12"
        >
          <div className="flex flex-col gap-4">
            <span className="flex w-fit items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold uppercase tracking-widest text-foreground">
              <FiBookOpen size={13} aria-hidden="true" /> Studio owner guide
            </span>
            <h2 className="text-[clamp(1.8rem,3.5vw,2.5rem)] font-bold leading-tight tracking-tight text-neutral-900">
              Everything you need is here.
            </h2>
            <ul className="flex flex-col gap-1.5 text-sm text-neutral-700">
              {["Set up and price your listing", "How payouts work", "Manage bookings & cancellations"].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <FiCheck size={14} aria-hidden="true" className="text-foreground" />
                  {item}
                </li>
              ))}
            </ul>
            <span className="flex w-fit items-center gap-1.5 font-semibold text-neutral-900">
              Open the guide
              <FiArrowUpRight aria-hidden="true" className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </span>
          </div>

          {/* Thumbnail of the Notion guide. */}
          <div aria-hidden="true" className="relative">
            <div className="absolute inset-4 rotate-3 rounded-2xl bg-neutral-200 transition duration-500 group-hover:rotate-6" />
            <div className="relative -rotate-1 overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/5 transition duration-500 group-hover:-translate-y-1 group-hover:rotate-0">
              <div className="flex items-center gap-1.5 border-b border-neutral-100 bg-neutral-50 px-4 py-2.5">
                <span className="size-2.5 rounded-full bg-neutral-300" />
                <span className="size-2.5 rounded-full bg-neutral-300" />
                <span className="size-2.5 rounded-full bg-neutral-300" />
                <span className="ml-3 truncate text-[11px] text-neutral-400">notion.site · For Studio Owners</span>
              </div>
              <div className="h-16 bg-neutral-100" />
              <div className="flex flex-col gap-3 px-6 pb-6">
                <span className="-mt-6 flex size-12 items-center justify-center rounded-xl bg-white text-neutral-900 shadow-md ring-1 ring-black/5"><FiBookOpen size={20} /></span>
                <p className="text-lg font-bold text-neutral-900">For Studio Owners</p>
                <ul className="flex flex-col divide-y divide-neutral-100 text-sm text-neutral-700">
                  {GUIDE_TOPICS.map((topic) => (
                    <li key={topic} className="flex items-center gap-2 py-2">
                      <FiFileText className="shrink-0 text-neutral-400" />
                      {topic}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </a>
      </Container>
    </section>
  );
}

function FinalCta({ role }: { role: UserRole | null }) {
  return (
    <section className="pb-20">
      <Container>
        <GradientBand title="Your next booking starts here." subtitle="No listing fee. Commission only on confirmed bookings.">
          <div className="[&_button]:bg-white [&_button]:text-neutral-950 [&_button:hover]:bg-white/90">
            <ListSpaceButton role={role} />
          </div>
        </GradientBand>
      </Container>
    </section>
  );
}

export default function ListSpaceLanding({ role, videoUrl }: Props) {
  return (
    <main className="min-h-screen bg-background">
      <Hero role={role} />
      <BrandStrip title="Brands already shooting at ContCave spaces" className="border-t-0" />
      <TourAndBenefits videoUrl={videoUrl} />
      <Steps />
      <OwnerGuide />
      <FinalCta role={role} />
    </main>
  );
}
