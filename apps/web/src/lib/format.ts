import { formatUnits, isAddress } from "viem";

/** "1,234.5" -> units. Returns null when the text is not a positive amount that fits in 64 bits. */
export function parseAmount(text: string, decimals = 6): bigint | null {
  const t = text.replace(/,/g, "").trim();
  if (!/^\d*\.?\d*$/.test(t) || !/\d/.test(t)) return null;
  const [w = "0", f = ""] = t.split(".");
  if (f.length > decimals) return null;
  const v = BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt((f || "").padEnd(decimals, "0") || "0");
  return v > 0n && (decimals > 6 || v < 2n ** 63n) ? v : null;
}
export const fmt = (v: bigint, decimals = 6, max = 2) => Number(formatUnits(v, decimals)).toLocaleString("en-US", { maximumFractionDigits: max, minimumFractionDigits: Math.min(2, max) });
export const usd = (v6: bigint) => `$${fmt(v6)}`;
/** Token units (6 decimals) times an 8-decimal USD price, in 6-decimal USD. */
export const worth = (units: bigint, price8: bigint) => (units * price8) / 100_000_000n;
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const bps = (v: bigint | number) => `${(Number(v) / 100).toFixed(2)}%`;
export const checkAddress = (t: string) => (isAddress(t.trim()) ? (t.trim() as `0x${string}`) : null);
export const when = (s: bigint | number, year?: number) => new Date(Number(s) * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: year ? "numeric" : undefined, hour: "2-digit", minute: "2-digit" });
/** For dates that can be far away: adds the year when it isn't this one. */
export const due = (s: bigint | number) => { const y = new Date(Number(s) * 1000).getFullYear(); return when(s, y === new Date().getFullYear() ? undefined : y); };
export function span(sec: number) {
  if (sec <= 0) return "now";
  const t = Math.ceil(sec / 60), d = Math.floor(t / 1440), h = Math.floor((t % 1440) / 60), m = t % 60; // rounded first, so never "23h 60m"
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}
