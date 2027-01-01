import { formatUnits } from "viem";
import { fmt, short } from "./format";
/** Dates and papers for a payroll. Everything is made in this browser. Paydays fall at 12:00 UTC. */
export const EVERY = ["When I choose", "Every week", "Every 2 weeks", "Every month"];
export const dayText = (s: number | bigint) => new Date(Number(s) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const toTime = (date: string) => Date.parse(`${date}T12:00:00Z`) / 1000;
export const toDate = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);

export function dateProblem(every: number, date: string, now: number): string | undefined {
  if (!every) return undefined;
  const t = toTime(date);
  if (!Number.isFinite(t)) return "Choose a date.";
  if (t <= now + 300) return "Choose a later date. Paydays are at 12:00 UTC.";
  if (t > now + 365 * 86400) return "Choose a date within a year.";
  if (every === 3 && new Date(t * 1000).getUTCDate() > 28) return "Choose day 1 to 28, so that every month has it.";
}
/** The payday after `t`, as the contract counts it. */
export function following(t: number, every: number): number {
  if (every !== 3) return t + (every === 1 ? 7 : 14) * 86400;
  const d = new Date(t * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()) / 1000;
}

/** A calendar file that reminds the admin of every payday. */
export function calendar(id: bigint, next: number, every: number, url: string): string {
  const stamp = (s: number) => new Date(s * 1000).toISOString().replace(/[-:]|\.\d+/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CipherFi//Payroll//EN", "BEGIN:VEVENT", `UID:payroll-${id}@cipherfi`, `DTSTAMP:${stamp(Date.now() / 1000)}`, `DTSTART:${stamp(next)}`, `DTEND:${stamp(next + 1800)}`,
    ...(every ? [`RRULE:FREQ=${every === 3 ? "MONTHLY" : `WEEKLY;INTERVAL=${every}`}`] : []), "SUMMARY:Payday", `DESCRIPTION:Pay your team at ${url}`, `URL:${url}`, "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:Payday in one hour", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export type Slip = { name: string; to: string; from: string; run: number; at: number; due?: bigint; paid?: bigint; unit: string; id: bigint; contract: string };
export function payslip(s: Slip): string {
  const row = (k: string, v: string) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`, money = (v?: bigint) => (v === undefined ? "Not available" : `${fmt(v, 6, 6)} ${s.unit}`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Payslip ${toDate(s.at)}</title><style>
body{font:17px/1.5 "Times New Roman",Times,serif;color:#101114;max-width:640px;margin:48px auto;padding:0 20px}h1{font-size:32px;margin:0}p{color:#5b5e68;margin:4px 0}.sum{font-size:40px;font-weight:bold;color:#101114;margin:26px 0 20px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px 14px 10px 0;border-bottom:1px solid #e3e4ea;vertical-align:top}th{width:34%;font-weight:normal;color:#5b5e68}td{word-break:break-all}@media print{body{margin:0}}
</style></head><body><h1>Payslip</h1><p>${esc(s.name || short(s.to))}, ${dayText(s.at)}</p><p class="sum">${money(s.paid)}</p><table>${row("Paid to", s.to)}${row("Paid by", s.from)}${s.due !== s.paid ? row("Agreed for this run", money(s.due)) : ""}${row("Pay run", String(s.run))}${row("Date (UTC)", new Date(s.at * 1000).toISOString().replace("T", " ").slice(0, 16))}${row("Network", "BNB testnet. Tokens have no value.")}${row("Contract", s.contract)}</table><p style="margin-top:24px">Made in a browser from amounts that only the payer and the person paid can read. It isn't a tax document. Anyone who has this file can read it.</p></body></html>`;
}

/** Quotes a cell. A leading = + - @ would run as a formula in a spreadsheet, so text cells get an apostrophe. */
const cell = (v: string, text = true) => `"${(text && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
export type Paid = { name: string; wallet: string; run: number; at: number; due?: bigint; paid?: bigint };
export function runCsv(rows: Paid[], unit: string): string {
  const num = (v?: bigint) => (v === undefined ? "not available" : formatUnits(v, 6));
  return `\uFEFF${[["Name", "Wallet address", "Pay run", "Date (UTC)", "Agreed", "Paid", "Token"].map((x) => cell(x)),
    ...rows.map((r) => [cell(r.name), cell(r.wallet), cell(String(r.run), false), cell(new Date(r.at * 1000).toISOString().replace("T", " ").slice(0, 16)), cell(num(r.due), false), cell(num(r.paid), false), cell(unit)])].map((r) => r.join(",")).join("\r\n")}\r\n`;
}
