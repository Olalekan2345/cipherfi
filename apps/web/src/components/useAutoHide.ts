"use client";
import { useEffect, useRef, type RefObject } from "react";
import { isDue, readAutoHide } from "@/lib/autohide";
const SIGNS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

/**
 * Calls `hide` after a quiet spell, or once the tab has been left for a while. `held` counts actions under way:
 * a phone switches to the wallet app to confirm, and that must not hide the result of the very action it confirms.
 */
export function useAutoHide(on: boolean, hide: () => void, held?: RefObject<number>) {
  const run = useRef(hide);
  useEffect(() => { run.current = hide; });
  useEffect(() => {
    if (!on) return;
    let active = Date.now(), left = document.hidden ? Date.now() : undefined;
    const check = () => {
      if (held?.current) active = Date.now();
      else if (isDue(Date.now(), active, left, readAutoHide())) run.current();
    };
    const sign = () => { active = Date.now(); };
    // Checked on the way back too, because browsers slow timers down in a hidden tab.
    const turn = () => { if (document.hidden) { left = Date.now(); return; } check(); left = undefined; };
    const timer = setInterval(check, 5_000);
    SIGNS.forEach((s) => window.addEventListener(s, sign, { passive: true }));
    document.addEventListener("visibilitychange", turn);
    return () => { clearInterval(timer); SIGNS.forEach((s) => window.removeEventListener(s, sign)); document.removeEventListener("visibilitychange", turn); };
  }, [on, held]);
}
