"use client";
import { useRef, useState, type ReactNode } from "react";
import { Check, Download, FileSpreadsheet, Plus, Trash2, Upload, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { verifyMessage, type Address } from "viem";
import { usePublicClient } from "wagmi";
import { CopyButton } from "@/components/CopyButton";
import { Button, Note, SelectField, Tabs, TextField, cx } from "@/components/ui";
import { CHAIN_ID } from "@/lib/config";
import { fmt, parseAmount, short } from "@/lib/format";
import { inviteLink, message, readReplies, type Reply } from "@/lib/joining";
import { cleanAmount, draft, fromText, guess, isBlank, merge, pickSheet, problems, toDrafts, type Columns, type Draft } from "@/lib/roster";
import { SheetError, readSheets, type Sheet } from "@/lib/sheet";

type How = "type" | "file" | "paste" | "invite";
const box = "min-h-11 w-full min-w-0 rounded-full border border-line bg-raised px-4 text-[15px] placeholder:text-muted aria-invalid:border-bad";
const count = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
export type Mark = { text: string; tone?: "ok" | "gold" };

/** Four ways to fill one list: type, upload, paste, or let people add themselves. Nothing leaves the browser here. */
export function People({ me, unit, list, onChange, mark }: { me: Address; unit: string; list: Draft[]; onChange: (l: Draft[]) => void; mark?: (d: Draft) => Mark | undefined }) {
  const [how, setHow] = useState<How>("file"), [signed, setSigned] = useState<Set<string>>(new Set());
  const addReplies = (replies: Reply[]) => { setSigned((s) => new Set([...s, ...replies.map((r) => r.wallet.toLowerCase())])); onChange(merge(list, replies.map((r) => draft({ name: r.name, wallet: r.wallet })))); };
  return (
    <div className="grid gap-5">
      <Tabs<How> label="How to add people" value={how} onChange={(h) => { setHow(h); if (h === "type" && !list.some(isBlank)) onChange([...list, draft()]); }} items={[["file", "Upload a sheet"], ["paste", "Paste"], ["type", "Type"], ["invite", "Invite by link"]]} />
      {how === "file" && <FromFile unit={unit} list={list} onChange={onChange} />}
      {how === "paste" && <FromText unit={unit} onAdd={(d) => onChange(merge(list, d))} />}
      {how === "type" && <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">Fill in one row per person.</p><Button kind="secondary" onClick={() => onChange([...list, draft()])}><Plus size={16} aria-hidden />Add a row</Button></div>}
      {how === "invite" && <Invite me={me} onAdd={addReplies} />}
      <Table me={me} unit={unit} list={list} onChange={onChange} mark={mark} signed={signed} typing={how === "type"} />
    </div>
  );
}

function FromFile({ unit, list, onChange }: { unit: string; list: Draft[]; onChange: (l: Draft[]) => void }) {
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [error, setError] = useState<string>();
  const [got, setGot] = useState<{ name: string; sheets: Sheet[]; sheet: number; cols: Columns; keys: string[] }>();
  const load = (name: string, sheets: Sheet[], sheet: number, cols: Columns, old: string[] = []) => {
    const people = toDrafts(sheets[sheet].rows, cols);
    setGot({ name, sheets, sheet, cols, keys: people.map((p) => p.key) });
    onChange(merge(list.filter((d) => !old.includes(d.key)), people));
  };
  const take = async (file?: File) => {
    setOver(false); setError(undefined);
    if (!file) return;
    try {
      const sheets = (await readSheets(file)).filter((s) => s.rows.length), best = pickSheet(sheets);
      if (!best) throw new SheetError("This file is empty.");
      load(file.name, sheets, sheets.indexOf(best), guess(best.rows));
    } catch (e) { setGot(undefined); setError(e instanceof SheetError ? e.message : "This file couldn't be read. Save it as .xlsx or CSV and try again."); }
    if (input.current) input.current.value = "";
  };
  const rows = got?.sheets[got.sheet].rows, width = Math.max(0, ...(rows?.map((r) => r.length) ?? []));
  const options = (none: string): [string, string][] => [["-1", none], ...Array.from({ length: width }, (_, i): [string, string] => { const title = got!.cols.first > 0 ? rows![got!.cols.first - 1]?.[i] : ""; return [String(i), title || `Column ${String.fromCharCode(65 + (i % 26))}`]; })];
  const pick = (c: Partial<Columns>) => got && load(got.name, got.sheets, got.sheet, { ...got.cols, ...c }, got.keys);
  return (
    <div className="grid gap-4">
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); void take(e.dataTransfer.files[0]); }} className={cx("grid justify-items-center gap-3 rounded-[22px] border-2 border-dashed px-5 py-8 text-center transition-colors", over ? "border-text bg-raised" : "border-line")}>
        <span className="grid size-14 place-items-center rounded-full bg-ink text-yellow"><FileSpreadsheet size={24} aria-hidden /></span>
        <p className="text-lg font-bold">Drop your Excel or CSV file here</p>
        <p className="max-w-md text-sm text-muted">It finds the names, wallets and amounts by itself. The file is read inside this browser and sent nowhere.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => input.current?.click()}><Upload size={16} aria-hidden />Choose a file</Button>
          <a href="/payroll-template.xlsx" download className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-5 text-[15px] font-semibold hover:border-text"><Download size={16} aria-hidden />Get an empty template</a>
        </div>
        <input ref={input} type="file" aria-label="Payroll file" accept=".xlsx,.xlsm,.csv,.tsv,.txt" className="sr-only" tabIndex={-1} onChange={(e) => void take(e.target.files?.[0])} />
      </div>
      {error && <Note tone="warn"><span role="alert">{error}</span></Note>}
      {got && (
        <div className="grid gap-4 rounded-[22px] bg-raised p-4">
          <p role="status" className="flex items-center gap-2 text-[15px]">{got.keys.length > 0 ? <Check size={17} className="shrink-0 text-ok" aria-hidden /> : <X size={17} className="shrink-0 text-bad" aria-hidden />}<span><b>{count(got.keys.length)}</b> read from {got.name}. {got.cols.wallet < 0 ? "No wallet addresses found. Choose their column." : got.cols.amount < 0 ? "No amounts found. Choose their column, or type them below." : "Check the columns, then the list below."}</span></p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {got.sheets.length > 1 && <SelectField label="Sheet" value={String(got.sheet)} onChange={(v) => load(got.name, got.sheets, Number(v), guess(got.sheets[Number(v)].rows), got.keys)} options={got.sheets.map((s, i) => [String(i), s.name || `Sheet ${i + 1}`])} />}
            <SelectField label="Names" value={String(got.cols.name)} onChange={(v) => pick({ name: Number(v), last: -1 })} options={options("No names")} />
            <SelectField label="Wallets" value={String(got.cols.wallet)} onChange={(v) => pick({ wallet: Number(v) })} options={options("Choose")} />
            <SelectField label={`Amounts in ${unit}`} value={String(got.cols.amount)} onChange={(v) => pick({ amount: Number(v) })} options={options("No amounts")} />
          </div>
        </div>
      )}
    </div>
  );
}

function FromText({ unit, onAdd }: { unit: string; onAdd: (d: Draft[]) => void }) {
  const [text, setText] = useState(""), [said, setSaid] = useState<string>();
  const add = () => {
    const found = fromText(text);
    if (!found.length) return setSaid("No wallet address found. Each line needs one that starts with 0x.");
    onAdd(found); setText(""); setSaid(`${count(found.length)} added to the list below.`);
  };
  return (
    <div className="grid gap-3">
      <label className="grid gap-1.5"><span className="pl-1 text-sm font-semibold">Copy the cells from Excel or Google Sheets, or type one person per line</span>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setSaid(undefined); }} rows={5} spellCheck={false} placeholder={`Name, 0x…, amount in ${unit}`} className="w-full rounded-[22px] border border-line bg-raised px-5 py-4 text-[15px] placeholder:text-muted" /></label>
      <div className="flex flex-wrap items-center gap-3"><Button kind="secondary" disabled={!text.trim()} onClick={add}>Add these people</Button><p role="status" className="text-sm text-muted">{said}</p></div>
    </div>
  );
}

function Invite({ me, onAdd }: { me: Address; onAdd: (r: Reply[]) => void }) {
  const client = usePublicClient({ chainId: CHAIN_ID }), [text, setText] = useState(""), [said, setSaid] = useState<string>(), [busy, setBusy] = useState(false);
  const link = inviteLink(window.location.origin, me);
  const add = async () => {
    setBusy(true); setSaid(undefined);
    const { good, bad } = await checkReplies(readReplies(text), me, client);
    setBusy(false);
    if (good.length) { onAdd(good); setText(""); }
    setSaid([good.length && `${count(good.length)} added. Now type what each should get.`, bad.length && `${count(bad.length)} left out: ${bad.join(" ")}`].filter(Boolean).join(" ") || "No reply found in that text. Paste the whole link they sent you.");
  };
  return (
    <div className="grid gap-5 rounded-[22px] bg-raised p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-5">
      <div className="w-fit self-start rounded-[18px] bg-white p-3"><QRCodeSVG value={link} size={132} bgColor="#ffffff" fgColor="#101114" title="QR code of your invite link" /></div>
      <div className="grid content-start gap-3">
        <p className="text-[15px]">Send this link to your team. Each person types their name and signs with their own wallet, so there are no addresses to copy. They send you back a reply link.</p>
        <div><CopyButton text={link} label="Copy invite link" done="Invite link copied" blocked="Your browser blocked copying. Let them scan the code instead." kind="secondary" /></div>
        <TextField label="Replies you got" value={text} onChange={setText} placeholder="Paste one or more reply links" hint="A signature proves the wallet is theirs, not who they are. If you aren't sure, call them." />
        <div className="flex flex-wrap items-center gap-3"><Button kind="secondary" busy={busy} disabled={!text.trim()} onClick={() => void add()}>Check and add</Button></div>
        <p role="status" className="text-sm text-muted empty:hidden">{said}</p>
      </div>
    </div>
  );
}

/** Keeps the replies that are for this admin and really signed by the wallet in them. */
export async function checkReplies(replies: Reply[], me: Address, client: ReturnType<typeof usePublicClient>) {
  const good: Reply[] = [], bad: string[] = [];
  for (const r of replies) {
    if (r.admin.toLowerCase() !== me.toLowerCase()) { bad.push(`${r.name || short(r.wallet)} replied to another admin.`); continue; }
    const q = { address: r.wallet, message: message(r), signature: r.sig };
    // Wallets that are contracts can't be checked offline, so the chain is asked about those.
    const ok = (await verifyMessage(q).catch(() => false)) || (await client?.verifyMessage(q).catch(() => false));
    if (ok) good.push(r); else bad.push(`${r.name || short(r.wallet)}'s signature doesn't match the wallet.`);
  }
  return { good, bad };
}

function Table({ me, unit, list, onChange, mark, signed, typing }: { me: Address; unit: string; list: Draft[]; onChange: (l: Draft[]) => void; mark?: (d: Draft) => Mark | undefined; signed: Set<string>; typing: boolean }) {
  const [fill, setFill] = useState(""), rows = list.filter((d) => !isBlank(d) || typing);
  const wrong = problems(rows, me), filled = rows.filter((d) => !isBlank(d)), bad = rows.filter((d, i) => wrong[i] && !isBlank(d)).length, empty = filled.filter((d) => !d.amount.trim()).length;
  const sum = filled.reduce((s, d) => s + (parseAmount(d.amount) ?? 0n), 0n), set = (key: string, p: Partial<Draft>) => onChange(list.map((d) => (d.key === key ? { ...d, ...p } : d)));
  if (!rows.length) return null;
  const cols = "md:grid-cols-[24px_minmax(0,1fr)_minmax(0,2.7fr)_minmax(0,104px)_44px]";
  return (
    <div className="grid gap-3">
      <div className={cx("hidden gap-2 px-1 text-sm font-semibold text-muted md:grid", cols)} aria-hidden><span /><span className="pl-2">Name</span><span className="pl-2">Wallet address</span><span className="pl-2">Pay in {unit}</span><span /></div>
      <ul className="grid gap-2 max-md:gap-3">{rows.map((d, i) => {
        const w = isBlank(d) ? undefined : wrong[i], m: Mark | undefined = signed.has(d.wallet.trim().toLowerCase()) ? { text: "Signed by this wallet", tone: "ok" } : w ? undefined : mark?.(d), id = `${d.key}-p`;
        const field = (f: "name" | "wallet" | "amount", label: string, more: string, extra?: object): ReactNode => <input aria-label={`${label}, row ${i + 1}`} aria-invalid={w?.field === f ? true : undefined} aria-describedby={w?.field === f ? id : undefined} value={d[f]} onChange={(e) => set(d.key, { [f]: e.target.value })} autoComplete="off" spellCheck={false} className={cx(box, more)} {...extra} />;
        return (
          <li key={d.key} className="max-md:rounded-[22px] max-md:border max-md:border-line max-md:p-3">
            <div className={cx("grid items-center gap-2 max-md:grid-cols-[minmax(0,1fr)_44px]", cols)}>
              <span className="num text-center text-sm text-muted max-md:hidden">{i + 1}</span>
              {field("name", "Name", "", { placeholder: "Name", maxLength: 60 })}
              <div className="max-md:order-3 max-md:col-span-2">{field("wallet", "Wallet address", "num px-3! text-[12.5px]! max-md:text-[13px]!", { placeholder: "0x…" })}</div>
              <div className="max-md:order-4 max-md:col-span-2">{field("amount", `Pay in ${unit}`, "num md:text-right", { placeholder: "0.00", inputMode: "decimal", onBlur: () => { const c = cleanAmount(d.amount); if (c !== d.amount) set(d.key, { amount: c }); } })}</div>
              <button type="button" aria-label={`Take row ${i + 1} off the list`} onClick={() => onChange(list.filter((x) => x.key !== d.key))} className="grid size-11 place-items-center rounded-full text-muted hover:bg-raised hover:text-bad"><Trash2 size={17} aria-hidden /></button>
            </div>
            {(w || m) && <p className="mt-1 flex flex-wrap gap-x-4 pl-4 text-[13px] font-semibold md:pl-11">{m && <span className={cx("inline-flex items-center gap-1", m.tone === "ok" ? "text-ok" : m.tone === "gold" ? "text-gold" : "text-muted")}>{m.tone === "ok" && <Check size={13} strokeWidth={3} aria-hidden />}{m.text}</span>}{w && <span id={id} className="text-bad">{w.text}</span>}</p>}
          </li>
        );
      })}</ul>
      {empty > 1 && <form className="flex flex-wrap items-center gap-2 rounded-[22px] bg-raised p-3 text-[15px]" onSubmit={(e) => { e.preventDefault(); const c = cleanAmount(fill); if (parseAmount(c)) onChange(list.map((d) => (isBlank(d) || d.amount.trim() ? d : { ...d, amount: c }))); }}><label className="flex flex-wrap items-center gap-2"><span className="pl-2">Give the {empty} without an amount</span><input value={fill} onChange={(e) => setFill(e.target.value)} inputMode="decimal" placeholder="0.00" className={cx(box, "num w-32!")} /></label><Button type="submit" kind="secondary" disabled={!parseAmount(cleanAmount(fill))}>{unit} each</Button></form>}
      {filled.length > 0 && <p role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[15px]"><span><b>{count(filled.length)}</b>, <b className="num">{fmt(sum, 6, 6)} {unit}</b> in total.</span>{bad > 0 && <span className="font-semibold text-bad">{bad} {bad === 1 ? "row needs" : "rows need"} fixing. <button type="button" className="underline underline-offset-2" onClick={() => onChange(list.filter((d) => { const k = rows.indexOf(d); return k < 0 || !wrong[k]; }))}>Take {bad === 1 ? "it" : "them"} off</button></span>}</p>}
    </div>
  );
}
/** True when every filled row can be saved. */
export const ready = (list: Draft[], me: Address) => { const l = list.filter((d) => !isBlank(d)); return l.length > 0 && problems(l, me).every((p) => !p); };
