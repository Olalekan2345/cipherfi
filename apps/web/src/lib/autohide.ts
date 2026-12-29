/** When revealed values disappear by themselves. Minutes, and 0 means never. Kept in this browser. */
export type AutoHide = { idle: number; away: number };
export const DEFAULT: AutoHide = { idle: 5, away: 1 };
const KEY = "cipherfi.autohide", listeners = new Set<() => void>();
const whole = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1440 ? v : d);
let cache: { raw: string | null; value: AutoHide } = { raw: null, value: DEFAULT };

export function readAutoHide(): AutoHide {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (raw === cache.raw) return cache.value;
  let v: Partial<AutoHide> = {};
  try { v = JSON.parse(raw ?? "{}") ?? {}; } catch { /* damaged: use the defaults */ }
  cache = { raw, value: { idle: whole(v.idle, DEFAULT.idle), away: whole(v.away, DEFAULT.away) } };
  return cache.value;
}
export function saveAutoHide(v: AutoHide) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}
export const watchAutoHide = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** `left` is when the tab was left, if it still is. Times are in milliseconds. */
export const isDue = (now: number, active: number, left: number | undefined, s: AutoHide) =>
  (s.idle > 0 && now - active >= s.idle * 60_000) || (left !== undefined && s.away > 0 && now - left >= s.away * 60_000);
