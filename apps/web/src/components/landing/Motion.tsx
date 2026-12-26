"use client";
import { useEffect, useRef, useState, type ComponentProps } from "react";

/** Runs an entrance once, when the block first comes on screen. */
export function Seen({ amount = 0.25, ...p }: ComponentProps<"div"> & { amount?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: amount });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [amount]);
  return <div ref={ref} data-seen={seen} {...p} />;
}

/** Writes how far this tall section has scrolled past, as --p from 0 to 1, and which step that is. `first` is for the opening scene, which stays put while the next one slides over it. */
export function Track({ steps = 0, first, ...p }: ComponentProps<"section"> & { steps?: number; first?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let frame = 0;
    const set = () => {
      frame = 0;
      const r = el.getBoundingClientRect(), v = Math.min(1, Math.max(0, first ? scrollY / innerHeight : -r.top / Math.max(1, r.height - innerHeight)));
      el.style.setProperty("--p", v.toFixed(4));
      if (steps) el.dataset.step = String(Math.min(steps, 1 + Math.floor(v * steps)));
    };
    const ask = () => { frame ||= requestAnimationFrame(set); };
    set();
    addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask);
    return () => { cancelAnimationFrame(frame); removeEventListener("scroll", ask); removeEventListener("resize", ask); };
  }, [steps, first]);
  return <section ref={ref} data-step={steps ? 1 : undefined} {...p} />;
}
