import { formatUnits } from "viem";
import { net, usdOf, type Book } from "./book";
import { GROUPS } from "./access";
import type { Checked } from "./log";
import { fmt, usd } from "./format";
/** Builds the statement as text, in the browser. It is handed to the browser's own download and sent nowhere. */
const day = (s: number) => new Date(s * 1000).toISOString().replace("T", " ").slice(0, 16);
const num = (v: bigint) => formatUnits(v, 6);
/** Quotes a cell. A leading = + - @ would run as a formula in a spreadsheet, so text cells get an apostrophe. */
const cell = (v: string, text = true) => `"${(text && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const group = (k: string) => GROUPS.find((g) => g.key === k)!.name;
const RESULT = { success: "Confirmed", reverted: "Failed", pending: "Pending", unknown: "Check on BscScan" };

export function toCsv(b: Book, sent: Checked[]): string {
  const rows = [
    ["Section", "Item", "Detail", "Date (UTC)", "Amount", "Token", "US dollars"].map((x) => cell(x)),
    ...b.lines.map((l) => { const d = usdOf(l, b.price); return [cell(group(l.group)), cell(l.item), cell(l.detail), cell(l.at ? day(l.at) : ""), cell(l.value === undefined ? "not available" : num(l.value), false), cell(l.unit), cell(d === undefined ? "" : num(d), false)]; }),
    ...sent.map((t) => [cell("Transactions sent from this browser"), cell(t.label), cell(`${RESULT[t.state]} ${t.hash}`), cell(day(t.at)), cell(""), cell(""), cell("")]),
  ];
  return `\uFEFF${[`${cell("CipherFi statement")},${cell(b.owner)}`, `${cell("Made (UTC)")},${cell(day(b.at))}`, `${cell("Network")},${cell("BNB testnet. Tokens have no value.")}`, "", ...rows.map((r) => r.join(","))].join("\r\n")}\r\n`;
}

export function toHtml(b: Book, sent: Checked[]): string {
  const total = net(b), keys = [...new Set(b.lines.map((l) => l.group))];
  const table = (head: string[], rows: string[][]) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i > 2 ? ' class="n"' : ""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const body = keys.map((k) => `<h2>${esc(group(k))}</h2>${table(["Item", "Detail", "Date (UTC)", "Amount", "US dollars"], b.lines.filter((l) => l.group === k).map((l) => { const d = usdOf(l, b.price); return [esc(l.item), esc(l.detail), l.at ? day(l.at) : "", l.value === undefined ? "Not available" : `${fmt(l.value, 6, 6)} ${esc(l.unit)}`, d === undefined ? "" : usd(d)]; }))}`).join("");
  const tx = sent.length ? `<h2>Transactions sent from this browser</h2>${table(["Action", "Result", "Date (UTC)"], sent.map((t) => [`${esc(t.label)}<br><small>${esc(t.hash)}</small>`, RESULT[t.state], day(t.at)]))}` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>CipherFi statement</title><style>
body{font:16px/1.5 "Times New Roman",Times,serif;color:#101114;max-width:900px;margin:40px auto;padding:0 20px}h1{font-size:30px;margin:0 0 4px}h2{font-size:17px;margin:30px 0 8px}p{margin:4px 0;color:#5b5e68}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:7px 10px 7px 0;border-bottom:1px solid #e3e4ea;vertical-align:top}th{font-size:13px;color:#5b5e68}.n{font-variant-numeric:tabular-nums;white-space:nowrap}small{color:#5b5e68;word-break:break-all}strong{color:#101114;font-size:20px}@media print{body{margin:0}}
</style></head><body><h1>CipherFi statement</h1><p>Wallet ${esc(b.owner)}</p><p>Made ${day(b.at)} UTC on BNB testnet. Test tokens have no value.</p>${total === undefined ? "" : `<p><strong>${total < 0n ? `-${usd(-total)}` : usd(total)}</strong> owned, public tokens included, after what is owed to the pool. Loans between people are listed, not counted.</p>`}${b.missing ? `<p>${b.missing} value${b.missing > 1 ? "s" : ""} could not be read when this was made.</p>` : ""}${body}${tx}<h2>About this file</h2><p>Made in the wallet owner's browser from encrypted balances that only they can read. It isn't an official or audited document. Anyone who has this file can read it.</p></body></html>`;
}

export function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
