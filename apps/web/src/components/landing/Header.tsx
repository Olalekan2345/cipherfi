"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cx } from "@/lib/cx";

/** Takes the colours of the scene behind it, steps aside while you scroll down and comes back when you scroll up. */
export function Header() {
  const [dark, setDark] = useState(false), [away, setAway] = useState(false);
  useEffect(() => {
    const scenes = [...document.querySelectorAll<HTMLElement>("[data-tone]")];
    let last = scrollY;
    const look = () => {
      const y = scrollY;
      if (Math.abs(y - last) > 6) { setAway(y > last && y > innerHeight * 0.5); last = y; }
      let tone = "light";
      for (const s of scenes) { const r = s.getBoundingClientRect(); if (r.top <= 40 && r.bottom > 40) tone = s.dataset.tone!; }
      setDark(tone === "dark");
    };
    look();
    addEventListener("scroll", look, { passive: true }); addEventListener("resize", look);
    return () => { removeEventListener("scroll", look); removeEventListener("resize", look); };
  }, []);
  return (
    <header className={cx("pointer-events-none fixed inset-x-0 top-0 z-50 flex items-center justify-between px-5 py-4 text-text transition-[color,translate] duration-300 focus-within:translate-y-0 sm:px-10 sm:py-6", dark && "dark", away && "-translate-y-full")}>
      <Link href="/" className="pointer-events-auto"><Image src={dark ? "/brand/cipherfi-lockup-dark.svg" : "/brand/cipherfi-lockup-light.svg"} alt="CipherFi" width={152} height={44} priority className="h-9 w-auto sm:h-10" /></Link>
      <nav aria-label="Main" className="pointer-events-auto flex items-center gap-2 text-[15px] font-semibold">
        <Link href="/docs" className="hidden min-h-11 items-center rounded-full px-4 hover:underline sm:flex">How it works</Link>
        <Link href="/overview" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-bold text-on-primary hover:bg-primary/85">Open app</Link>
      </nav>
    </header>
  );
}
