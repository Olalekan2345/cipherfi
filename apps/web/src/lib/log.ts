import type { Hex } from "viem";
export type Status = "success" | "reverted";
/** Remembers this browser's transactions. Hash, label and result only: public facts, never amounts. */
export type Entry = { label: string; hash: Hex; at: number; status?: Status };
/** "unknown" means no node could say. It is not the same as pending. */
export type Checked = Entry & { state: Status | "pending" | "unknown" };
type Node = { getTransactionReceipt: (a: { hash: Hex }) => Promise<{ status: Status }> };
const KEEP = 300;
const FRESH = 15 * 60; // seconds a transaction can wait before "pending" stops being a fair guess
const now = () => Math.floor(Date.now() / 1000);
const key = (a: string) => `cipherfi.tx.${a.toLowerCase()}`;
const save = (a: string, list: Entry[]) => { try { localStorage.setItem(key(a), JSON.stringify(list.slice(0, KEEP))); } catch { /* storage full or blocked */ } };
export function recall(a?: string): Entry[] {
  if (!a || typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(key(a)) ?? "[]"); } catch { return []; }
}
export const remember = (a: string, label: string, hash: Hex) => save(a, [{ label, hash, at: now() }, ...recall(a)]);
/** A result never changes, so it is kept once known. */
export const conclude = (a: string, hash: Hex, status: Status) => save(a, recall(a).map((e) => (e.hash === hash ? { ...e, status } : e)));

/** Public nodes drop old receipts and then answer "not found", so every node is asked before giving up. */
export function review(a: string | undefined, limit: number, nodes: Node[]): Promise<Checked[]> {
  return Promise.all(recall(a).slice(0, limit).map(async (e): Promise<Checked> => {
    if (e.status) return { ...e, state: e.status };
    for (const node of nodes) {
      const status = await node.getTransactionReceipt({ hash: e.hash }).then((r) => r.status, () => undefined);
      if (status) { conclude(a!, e.hash, status); return { ...e, status, state: status }; }
    }
    return { ...e, state: now() - e.at < FRESH ? "pending" : "unknown" };
  }));
}
