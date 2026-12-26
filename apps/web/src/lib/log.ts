import type { Hex } from "viem";
/** Remembers this browser's transaction hashes. Hashes and labels only: public facts, never amounts. */
export type Entry = { label: string; hash: Hex; at: number };
const key = (a: string) => `cipherfi.tx.${a.toLowerCase()}`;
export function recall(a?: string): Entry[] {
  if (!a || typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(key(a)) ?? "[]"); } catch { return []; }
}
export function remember(a: string, label: string, hash: Hex) {
  try { localStorage.setItem(key(a), JSON.stringify([{ label, hash, at: Math.floor(Date.now() / 1000) }, ...recall(a)].slice(0, 100))); } catch { /* storage full or blocked */ }
}
