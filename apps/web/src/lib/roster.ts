import { getAddress, isAddress } from "viem";
import { parseAmount } from "./format";
import { parseText, type Sheet } from "./sheet";
/** Turns any sheet with wallets in it into a list of people, and says what is wrong with each row. */
export type Draft = { key: string; name: string; wallet: string; amount: string };
export type Field = "name" | "wallet" | "amount";
/** Column numbers from 0, or -1 when the sheet has no such column. `last` is a separate family name. */
export type Columns = { name: number; last: number; wallet: number; amount: number; first: number };

let made = 0;
export const draft = (d: Partial<Draft> = {}): Draft => ({ key: `r${++made}`, name: "", wallet: "", amount: "", ...d });
export const isBlank = (d: Draft) => !d.name.trim() && !d.wallet.trim() && !d.amount.trim();

const WALLET = /0x[0-9a-fA-F]{40}(?![0-9a-zA-Z])/;
/** The wallet inside a cell, also when the cell is a BscScan link or has text around it. */
export const findWallet = (cell = "") => WALLET.exec(cell)?.[0];

/**
 * "$1,200.50", "1.200,50", "1 200 cUSDC" all become "1200.50". Three digits after a single comma are thousands, as in
 * English. Anything unclear comes back as it was, so the person sees it marked instead of a guess being paid.
 */
export function cleanAmount(cell = ""): string {
  const raw = cell.trim(), t = raw.replace(/\b(?:cUSDC|USDCMock|USDC|ctUSDT|tUSDT|USDT|ctBNB|tBNBx|tBNB|BNB|USD|EUR|GBP|NGN)\b/gi, "").replace(/[$€£₦\s\u00a0\u202f']/g, "");
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(t)) return raw;
  const dot = t.lastIndexOf("."), comma = t.lastIndexOf(",");
  const english = /^\d{1,3}(,\d{3})+(\.\d*)?$|^\d*(\.\d*)?$/, european = /^\d{1,3}(\.\d{3})+,\d*$|^\d*,\d*$/;
  const n = english.test(t) ? t.replace(/,/g, "") : dot < comma && european.test(t) ? t.replace(/\./g, "").replace(",", ".") : undefined;
  if (n === undefined) return raw;
  const [w, f = ""] = n.split(".");
  if (f.length <= 6) return n;
  // Formulas leave long tails. Amounts on chain have 6 decimals.
  const up = BigInt(f[6]) >= 5n ? 1n : 0n, v = BigInt(`${w || "0"}${f.slice(0, 6)}`) + up, s = v.toString().padStart(7, "0");
  return `${s.slice(0, -6)}.${s.slice(-6)}`.replace(/\.?0+$/, "");
}

const HEAD = {
  wallet: /\b(wallet|address|account)\b/i,
  last: /\b(last|family|sur) ?name\b|\bsurname\b/i,
  name: /\b(full |first |given |employee |staff |legal )?name\b|\b(employee|staff|person|contractor|payee|recipient|member|worker)\b/i,
  amount: /\b(amount|salary|pay|wage|wages|net|gross|total|payment|compensation|stipend|rate)\b/i,
};
const numeric = (c?: string) => !!c && !WALLET.test(c) && /^\d*\.?\d+$/.test(cleanAmount(c));

/** Finds the columns by what is in them, and by their titles where that helps. */
export function guess(rows: string[][]): Columns {
  const width = Math.max(0, ...rows.map((r) => r.length)), cols = Array.from({ length: width }, (_, i) => i);
  const score = (i: number, ok: (c?: string) => boolean) => rows.reduce((n, r) => n + (ok(r[i]) ? 1 : 0), 0);
  const best = (list: number[], f: (i: number) => number) => list.reduce((a, i) => (f(i) > (a < 0 ? 0 : f(a)) ? i : a), -1);
  const found = best(cols, (i) => score(i, (c) => !!findWallet(c)));
  // Without a single wallet, a first row that reads like titles is one.
  const titled = found < 0 && !!rows[0]?.some((c) => HEAD.wallet.test(c) || HEAD.amount.test(c) || HEAD.name.test(c)) && !rows[0].some(numeric);
  const wallet = titled ? rows[0].findIndex((c) => HEAD.wallet.test(c)) : found;
  const firstData = found < 0 ? (titled ? 1 : 0) : rows.findIndex((r) => findWallet(r[found])), titles = rows.slice(0, Math.max(0, firstData)).findLast((r) => r.filter(Boolean).length > 1) ?? [];
  const first = firstData, title = (i: number) => titles[i] ?? "";
  const data = rows.slice(first), rest = cols.filter((i) => i !== wallet), count = (i: number, ok: (c?: string) => boolean) => data.reduce((n, r) => n + (ok(r[i]) ? 1 : 0), 0);
  const money = rest.filter((i) => count(i, numeric) > 0);
  // "Net pay" says more than "gross", and a titled column more than an employee number.
  const rank = (i: number) => (/\bnet\b/i.test(title(i)) ? 4 : /\b(amount|payment|total)\b/i.test(title(i)) ? 3 : HEAD.amount.test(title(i)) ? 2 : /\b(id|no|number|phone|age|year|date|#)\b/i.test(title(i)) ? -1 : 0);
  const amount = money.length ? money.reduce((a, i) => (rank(i) * 1e6 + count(i, numeric) > rank(a) * 1e6 + count(a, numeric) ? i : a)) : -1;
  const words = rest.filter((i) => i !== amount && count(i, (c) => !!c && /\p{L}/u.test(c)) > 0), last = words.find((i) => HEAD.last.test(title(i))) ?? -1;
  const name = words.find((i) => i !== last && HEAD.name.test(title(i))) ?? words.find((i) => i !== last && !title(i)) ?? -1;
  return { wallet, amount: rank(amount) < 0 ? -1 : amount, name, last, first };
}

export function toDrafts(rows: string[][], c: Columns): Draft[] {
  const at = (r: string[], i: number) => (i < 0 ? "" : (r[i] ?? "")), titles = c.first > 0 ? rows[c.first - 1].length : 0;
  /** A CSV that says 1,200 without quotes breaks it into 1 and 200. With a title row that shows. Without one it is marked, never guessed. */
  const money = (r: string[]) => {
    const a = at(r, c.amount), b = r[c.amount + 1] ?? "";
    if (c.amount < 0 || !/^\D{0,2}\d{1,3}$/.test(a) || !/^\d{3}(\.\d+)?$/.test(b) || (titles && r.length <= titles)) return cleanAmount(a);
    return titles ? cleanAmount(`${a},${b}`) : `${a},${b}?`;
  };
  return rows.slice(c.first).map((r) => draft({ name: [at(r, c.name), at(r, c.last)].filter(Boolean).join(" ").slice(0, 60), wallet: findWallet(at(r, c.wallet)) ?? at(r, c.wallet), amount: money(r) }))
    .filter((d) => !isBlank(d) && !(!d.wallet && (!d.name || /^(sub ?|grand ?)?total\b/i.test(d.name)))); // a sum at the bottom isn't a person
}
/**
 * People from pasted text. Cells copied from a spreadsheet, or text with a title row, are read as a table. Otherwise
 * each line is read around its wallet, so "Ann 0x12… 1,200" works and its comma isn't taken for a new column.
 */
export function fromText(text: string): Draft[] {
  const rows = parseText(text), c = guess(rows);
  if (text.includes("\t") || (c.first > 0 && c.wallet >= 0 && rows[c.first - 1].some((x) => HEAD.wallet.test(x) || HEAD.amount.test(x)))) return toDrafts(rows, c).filter((d) => findWallet(d.wallet));
  return text.split(/\r?\n/).flatMap((line) => {
    const w = findWallet(line);
    if (!w) return [];
    const words = line.replace(w, " ").split(/\s+|[;|"]|(?<!\d),|,(?!\d{3}(?!\d))/).filter((x) => /[\p{L}\p{N}]/u.test(x)), k = words.findLastIndex((x) => numeric(x));
    return [draft({ name: words.filter((_, i) => i !== k).join(" ").slice(0, 60), wallet: w, amount: k < 0 ? "" : cleanAmount(words[k]) })];
  });
}
/** Adds people to a list. Someone who is already on it is updated instead of added twice. */
export function merge(list: Draft[], more: Draft[]): Draft[] {
  const out = list.filter((d) => !isBlank(d)), at = new Map(out.map((d, i) => [d.wallet.trim().toLowerCase(), i]));
  for (const d of more) {
    const k = d.wallet.trim().toLowerCase(), i = k ? at.get(k) : undefined;
    if (i === undefined) { at.set(k, out.length); out.push(d); } else out[i] = { ...out[i], name: d.name || out[i].name, amount: d.amount || out[i].amount };
  }
  return out;
}
/** The sheet with the most wallets in it. Workbooks often open on a cover page. */
export const pickSheet = (sheets: Sheet[]) => sheets.reduce<Sheet | undefined>((a, s) => { const n = (x?: Sheet) => x?.rows.reduce((k, r) => k + (r.some(findWallet) ? 1 : 0), 0) ?? -1; return n(s) > n(a) ? s : a; }, undefined);

export type Problem = { field: Field; text: string };
/** What stops a row from being saved. `amountNeeded` is false where an empty amount means "as usual". */
export function problems(list: Draft[], me?: string, amountNeeded = true): (Problem | undefined)[] {
  const seen = new Map<string, number>();
  return list.map((d, i) => {
    const w = d.wallet.trim();
    if (!w) return { field: "wallet", text: "Add a wallet address." };
    if (!isAddress(w, { strict: false })) return { field: "wallet", text: "That isn't a wallet address." };
    if (!isAddress(w)) return { field: "wallet", text: "This address has a typo. Copy it again." }; // its capitals are a checksum
    const k = w.toLowerCase(), other = seen.get(k);
    if (k === me?.toLowerCase()) return { field: "wallet", text: "That is your own wallet." };
    if (BigInt(k) === 0n) return { field: "wallet", text: "That isn't a wallet address." };
    if (other !== undefined) return { field: "wallet", text: `Same wallet as row ${other + 1}.` };
    seen.set(k, i);
    if (!d.amount.trim()) return amountNeeded ? { field: "amount", text: "Add an amount." } : undefined;
    return parseAmount(d.amount) ? undefined : { field: "amount", text: "Enter a positive amount with up to 6 decimals." };
  });
}
export const walletOf = (d: Draft) => getAddress(d.wallet.trim());

// ------------------------------------------------------------------ names

/** Names stay in this browser. The chain knows wallets only, and amounts are never kept here. */
const store = (admin: string) => `cipherfi.people.${admin.toLowerCase()}`;
export type Names = Record<string, string>;
export function namesOf(admin?: string): Names {
  if (!admin || typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(store(admin)) ?? "{}"); } catch { return {}; }
}
export function saveNames(admin: string, more: Names): Names {
  const all = namesOf(admin);
  for (const [w, n] of Object.entries(more)) { const k = w.toLowerCase(), v = n.trim().slice(0, 60); if (v) all[k] = v; else delete all[k]; }
  try { localStorage.setItem(store(admin), JSON.stringify(all)); } catch { /* storage blocked */ }
  return all;
}
