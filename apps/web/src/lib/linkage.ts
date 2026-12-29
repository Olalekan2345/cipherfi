import { fmt, span } from "./format";
/**
 * Spots a conversion that would let a stranger connect what you encrypted with what you decrypt.
 * Works only with conversions, which are public on chain. Nothing decrypted for your eyes ever gets in here.
 */
export type Move = { key: string; way: "in" | "out"; amount: string; at: number };
/** `use` is an amount that avoids the problem. Amounts have 6 decimals. */
export type Finding = { warn: boolean; text: string; use?: bigint };
const store = (a: string) => `cipherfi.moves.${a.toLowerCase()}`;

export function moves(a?: string): Move[] {
  if (!a || typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(store(a)) ?? "[]"); } catch { return []; }
}
export function addMove(a: string, m: Omit<Move, "at">) {
  try { localStorage.setItem(store(a), JSON.stringify([{ ...m, at: Math.floor(Date.now() / 1000) }, ...moves(a)].slice(0, 100))); } catch { /* storage blocked */ }
}

/** The size of the leading digit: 731.20 gives 100. */
const lead = (v: bigint) => 10n ** BigInt(v.toString().length - 1);
/** Two leading digits at most, such as 700, 750 or 0.25. Many people use these, so they stand out less. */
export const isRound = (v: bigint) => v % (lead(v) / 10n || 1n) === 0n;
const near = (a: bigint, b: bigint) => (a > b ? a - b : b - a) * 100n <= a;

/** The next round amount below `v` that isn't close to any of `avoid`. */
export function rounder(v: bigint, avoid: bigint[]): bigint | undefined {
  for (let u = lead(v), x = v - (v % u), i = 0; i < 20; i++) {
    if (x > 0n && x !== v && !avoid.some((a) => near(a, x))) return x;
    if (x <= u) u = u / 10n;
    if (u === 0n) return undefined;
    x -= u;
  }
}

export function inspect(m: { key: string; symbol: string; way: "in" | "out"; amount: bigint; have?: bigint }, past: Move[], now: number): Finding[] {
  const { amount: v, way } = m, out: Finding[] = [];
  const other = past.filter((p) => p.key === m.key && p.way !== way).map((p) => ({ v: BigInt(p.amount), at: p.at }));
  const did = way === "out" ? "encrypted" : "decrypted", doing = way === "out" ? "Decrypting" : "Encrypting";
  const use = rounder(v, other.map((o) => o.v));
  const same = other.find((o) => o.v === v), close = same ? undefined : other.find((o) => near(o.v, v));
  const total = other.reduce((s, o) => s + o.v, 0n);
  if (same) out.push({ warn: true, text: `You ${did} exactly ${fmt(v, 6, 6)} ${m.symbol} ${span(now - same.at)} ago. ${doing} the same amount connects the two.`, use });
  else if (close) out.push({ warn: true, text: `You ${did} ${fmt(close.v, 6, 6)} ${m.symbol} ${span(now - close.at)} ago. That is close enough to connect the two.`, use });
  else if (way === "out" && other.length > 1 && total === v) out.push({ warn: true, text: `This is exactly the total you encrypted, so the two can be connected.`, use });
  if (way === "out") {
    if (m.have !== undefined && m.have === v) out.push({ warn: true, text: "This is your whole balance, so the public amount shows exactly what you held.", use: out.length ? undefined : use });
    const last = other.length ? Math.max(...other.map((o) => o.at)) : 0;
    if (last && now - last < 3600) out.push({ warn: true, text: `You encrypted ${m.symbol} ${span(now - last)} ago. Waiting longer makes the two harder to connect.` });
  }
  if (!out.some((f) => f.use) && !same && !close && !isRound(v)) out.push({ warn: true, text: `An unusual amount like ${fmt(v, 6, 6)} is easy to recognise later. A round one stands out less.`, use });
  return out.length ? out : [{ warn: false, text: "This amount doesn't match your earlier conversions in this browser. Your address and the time are still public." }];
}
