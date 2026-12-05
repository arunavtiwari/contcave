"use client";

import useEmblaCarousel, { type UseEmblaCarouselType } from "embla-carousel-react";
import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { IconType } from "react-icons";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

import MediaButton from "@/components/ui/MediaButton";
import { cn } from "@/lib/utils";

export type CarouselApi = UseEmblaCarouselType[1];
type CarouselOptions = Parameters<typeof useEmblaCarousel>[0];

type CarouselContextValue = {
  carouselRef: UseEmblaCarouselType[0];
  api: CarouselApi;
  scrollPrev: () => void;
  scrollNext: () => void;
  canScrollPrev: boolean;
  canScrollNext: boolean;
  selectedIndex: number;
  slideCount: number;
};

const CarouselContext = createContext<CarouselContextValue | null>(null);

export function useCarousel() {
  const context = useContext(CarouselContext);
  if (!context) throw new Error("useCarousel must be used inside <Carousel>");
  return context;
}

type CarouselProps = Omit<ComponentProps<"div">, "onSelect"> & {
  opts?: CarouselOptions;
  /** Called with the index of the slide now in view. */
  onSelect?: (index: number) => void;
};

/** shadcn's Carousel: Embla for the scrolling, our MediaButton arrows, arrow keys while focus is inside. */
export function Carousel({ opts, onSelect, className, children, ...props }: CarouselProps) {
  const [carouselRef, api] = useEmblaCarousel(opts);
  const [state, setState] = useState({ canScrollPrev: false, canScrollNext: false, selectedIndex: opts?.startIndex ?? 0, slideCount: 0 });

  const sync = useCallback(
    (embla: NonNullable<CarouselApi>) => {
      const selectedIndex = embla.selectedScrollSnap();
      setState({
        canScrollPrev: embla.canScrollPrev(),
        canScrollNext: embla.canScrollNext(),
        selectedIndex,
        slideCount: embla.scrollSnapList().length,
      });
      onSelect?.(selectedIndex);
    },
    [onSelect]
  );

  useEffect(() => {
    if (!api) return;
    sync(api);
    api.on("reInit", sync).on("select", sync);
    return () => {
      api.off("reInit", sync).off("select", sync);
    };
  }, [api, sync]);

  const scrollPrev = useCallback(() => api?.scrollPrev(), [api]);
  const scrollNext = useCallback(() => api?.scrollNext(), [api]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      scrollPrev();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      scrollNext();
    }
  };

  return (
    <CarouselContext.Provider value={{ carouselRef, api, scrollPrev, scrollNext, ...state }}>
      <div
        role="region"
        aria-roledescription="carousel"
        onKeyDownCapture={onKeyDown}
        className={cn("relative", className)}
        {...props}
      >
        {children}
      </div>
    </CarouselContext.Provider>
  );
}

export function CarouselContent({ className, viewportClassName, ...props }: ComponentProps<"div"> & { viewportClassName?: string }) {
  const { carouselRef } = useCarousel();
  return (
    <div ref={carouselRef} className={cn("overflow-hidden", viewportClassName)}>
      <div className={cn("flex", className)} {...props} />
    </div>
  );
}

export function CarouselItem({ className, ...props }: ComponentProps<"div">) {
  return <div role="group" aria-roledescription="slide" className={cn("min-w-0 shrink-0 grow-0 basis-full", className)} {...props} />;
}

type ArrowProps = Omit<ComponentProps<typeof MediaButton>, "icon" | "onClick" | "aria-label"> & {
  icon?: IconType;
  "aria-label"?: string;
};

export function CarouselPrevious({ icon = FiChevronLeft, "aria-label": label = "Previous slide", ...props }: ArrowProps) {
  const { scrollPrev, canScrollPrev } = useCarousel();
  return <MediaButton icon={icon} aria-label={label} disabled={!canScrollPrev} onClick={scrollPrev} {...props} />;
}

export function CarouselNext({ icon = FiChevronRight, "aria-label": label = "Next slide", ...props }: ArrowProps) {
  const { scrollNext, canScrollNext } = useCarousel();
  return <MediaButton icon={icon} aria-label={label} disabled={!canScrollNext} onClick={scrollNext} {...props} />;
}
