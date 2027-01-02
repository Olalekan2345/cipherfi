"use client";
import { useEffect, useState } from "react";
/** Seconds since 1970, refreshed every 10 seconds, or as often as you ask. */
export function useNow(every = 10) {
  const [n, set] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => set(Math.floor(Date.now() / 1000)), every * 1_000); return () => clearInterval(t); }, [every]);
  return n;
}
