"use client";

import { useEffect, useState } from "react";
import { FiArrowUp } from "react-icons/fi";

import { floatingButton } from "@/components/ui/floatingButton";
import { cn } from "@/lib/utils";

export default function ScrollToTop({ className }: { className?: string }) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const toggleVisibility = () => setIsVisible(window.scrollY > 300);
    toggleVisibility();
    window.addEventListener("scroll", toggleVisibility, { passive: true });
    return () => window.removeEventListener("scroll", toggleVisibility);
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Scroll to top"
      className={cn(floatingButton(), "transition-[color,background-color,border-color,opacity,visibility] duration-150", !isVisible && "invisible opacity-0", className)}
    >
      <FiArrowUp aria-hidden="true" className="size-5" />
    </button>
  );
}
