"use client";
import { useEffect, useState } from "react";
/** Seconds since 1970, refreshed every 10 seconds. */
export function useNow() {
  const [n, set] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => set(Math.floor(Date.now() / 1000)), 10_000); return () => clearInterval(t); }, []);
  return n;
}
