"use client";

import { useEffect, useRef, useState } from "react";

const MIN_CHARS_PER_FRAME = 3;
const CATCH_UP_FRAMES = 12;

/** How much text to show on the next frame: a steady trickle when close, faster when far behind, so the reveal never lags for long. */
export function nextRevealLength(shown: number, target: number): number {
  if (shown >= target) return target;
  return Math.min(target, shown + Math.max(MIN_CHARS_PER_FRAME, Math.ceil((target - shown) / CATCH_UP_FRAMES)));
}

/**
 * Streamed text revealed at an even pace instead of in the uneven chunks the network delivers.
 * A replacement that does not extend what is already shown appears at once.
 */
export default function useSmoothText(text: string, streaming: boolean): string {
  const [length, setLength] = useState(streaming ? 0 : text.length);
  const shownRef = useRef({ text: streaming ? "" : text, length: streaming ? 0 : text.length });

  useEffect(() => {
    const shown = shownRef.current;
    if (!streaming || !text.startsWith(shown.text.slice(0, shown.length))) {
      shownRef.current = { text, length: text.length };
      setLength(text.length);
      return;
    }
    shown.text = text;
    let frame = 0;
    const tick = () => {
      const next = nextRevealLength(shownRef.current.length, text.length);
      shownRef.current.length = next;
      setLength(next);
      if (next < text.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, streaming]);

  return text.slice(0, length);
}
