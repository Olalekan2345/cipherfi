/**
 * Reads .xlsx, .csv and pasted cells inside this browser. No library and no upload, because a payroll file holds the
 * very numbers CipherFi keeps private.
 */
export type Sheet = { name: string; rows: string[][] };
/** A problem the person can fix. Its message is shown as it is. */
export class SheetError extends Error {}
const MAX_FILE = 5_000_000, MAX_PART = 40_000_000, MAX_ROWS = 5_000, MAX_COLS = 60;
const BROKEN = "This file can't be read. Open it in your spreadsheet app, save it again as .xlsx or CSV, and try that one.";

export async function readSheets(file: Blob): Promise<Sheet[]> {
  if (file.size > MAX_FILE) throw new SheetError("This file is larger than 5 MB. Save only the payroll sheet on its own.");
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new SheetError("This is an old Excel file, or it has a password. Save it as .xlsx without a password, or as CSV.");
  if (b[0] !== 0x50 || b[1] !== 0x4b) return [{ name: "", rows: parseText(decode(b)) }];
  try { return await xlsx(b); } catch (e) { throw e instanceof SheetError ? e : new SheetError(BROKEN); }
}

// ------------------------------------------------------------------ text

function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } // older Excel
}

/** Comma, semicolon, tab or bar separated text, with quoted cells. The separator is whichever splits the first lines best. */
export function parseText(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "").replace(/^sep=(.)\r?\n/i, ""), head = t.replace(/"(?:[^"]|"")*"/g, "").split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  const count = (d: string) => head.reduce((n, l) => n + l.split(d).length - 1, 0);
  const sep = count("\t") ? "\t" : [";", ",", "|"].reduce((a, d) => (count(d) > count(a) ? d : a), ",");
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ""; }, endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row.slice(0, MAX_COLS)); row = []; };
  for (let i = 0; i < t.length && rows.length < MAX_ROWS; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { cell = ""; quoted = true; }
    else if (c === sep) endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

// ------------------------------------------------------------------ .xlsx, a zip of small XML files

async function unzip(b: Uint8Array): Promise<(name: string) => Promise<string | undefined>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new SheetError(BROKEN);
  const files = new Map<string, { at: number; size: number; method: number }>();
  for (let i = 0, p = v.getUint32(end + 16, true), n = v.getUint16(end + 10, true); i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new SheetError(BROKEN);
    const len = v.getUint16(p + 28, true);
    files.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)).replace(/\\/g, "/").toLowerCase(), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name.replace(/^\//, "").toLowerCase());
    if (!f) return undefined;
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), data = b.slice(from, from + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    if (f.method !== 8) throw new SheetError(BROKEN);
    // Counted while it unpacks, so a tiny file that swells to gigabytes stops early.
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), text = new TextDecoder();
    let out = "", size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return out + text.decode();
      if ((size += value.length) > MAX_PART) { void reader.cancel(); throw new SheetError("This file is too large to read here. Save only the payroll sheet on its own."); }
      out += text.decode(value, { stream: true });
    }
  };
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, h, d, n) => { if (n) return NAMED[n] ?? all; const c = parseInt(h ?? d, h ? 16 : 10); return c <= 0x10ffff ? String.fromCodePoint(c) : ""; }).replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const attr = (tag: string, name: string) => { const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}=(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? plain(m[1] ?? m[2]) : undefined; };
/** All text pieces of a cell. Phonetic hints, used in Japanese files, are left out. */
const texts = (x: string) => [...x.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => plain(m[1])).join("");
/** Excel stores 0.3 as 0.30000000000000004 but shows 15 digits at most, so this does too. */
const number = (s: string) => { const n = Number(s); return !s || !Number.isFinite(n) ? s : Math.abs(n) >= 1e15 || Number.isInteger(n) ? n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 }) : Number(n.toPrecision(15)).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 15 }); };
const column = (ref: string) => { let n = 0; for (const c of ref) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

async function xlsx(b: Uint8Array): Promise<Sheet[]> {
  const open = await unzip(b), book = await open("xl/workbook.xml"), rels = await open("xl/_rels/workbook.xml.rels");
  if (!book || !rels) throw new SheetError("This isn't an Excel workbook. Save it as .xlsx or CSV.");
  const target = new Map([...rels.matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], "Id"), attr(m[1], "Target") ?? ""]));
  const shared = [...((await open("xl/sharedStrings.xml")) ?? "").matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g)].map((m) => texts(m[1] ?? ""));
  const out: Sheet[] = [];
  for (const m of book.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)) {
    if (/hidden/i.test(attr(m[1], "state") ?? "")) continue;
    const id = /(?:^|\s)\w+:id=["']([^"']+)["']/.exec(m[1])?.[1], path = target.get(id);
    const xml = path && (await open(path.startsWith("/") ? path : `xl/${path}`));
    if (xml) out.push({ name: attr(m[1], "name") ?? "", rows: cells(xml, shared) });
  }
  return out;
}

function cells(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const r of xml.matchAll(/<(?:\w+:)?row(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const row: string[] = [];
    for (const c of (r[1] ?? "").matchAll(/<(?:\w+:)?c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = /^[A-Z]+/.exec(attr(c[1], "r") ?? "")?.[0], i = ref ? column(ref) : row.length, type = attr(c[1], "t") ?? "n", body = c[2] ?? "";
      if (i >= MAX_COLS) continue;
      const v = plain(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1] ?? "");
      while (row.length < i) row.push("");
      row[i] = (type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? texts(body) : type === "n" ? number(v) : type === "e" ? "" : v).trim();
    }
    if (row.some(Boolean)) rows.push(row);
    if (rows.length >= MAX_ROWS) break;
  }
  return rows;
}
