"use client";
import { useRef, useState } from "react";
import { CalendarPlus, Download, FileSpreadsheet, Pencil, Trash2, UserPlus } from "lucide-react";
import type { Address, Hex } from "viem";
import { useReadContract } from "wagmi";
import { payrollAbi, tokenAbi } from "@/generated/abis";
import { CopyButton } from "@/components/CopyButton";
import { usePrivacy, useSecrets } from "@/components/Privacy";
import { Badge, Button, Card, Empty, Note, Private, Row, Skeleton, Status, Tabs, cx } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { explain } from "@/lib/errors";
import { useFlow, type Flow } from "@/lib/flow";
import { fmt, parseAmount, short } from "@/lib/format";
import { EVERY, calendar, dayText, following, payslip, runCsv, toDate } from "@/lib/payday";
import { cleanAmount, draft, guess, isBlank, namesOf, pickSheet, saveNames, toDrafts, type Draft, type Names } from "@/lib/roster";
import { SheetError, readSheets } from "@/lib/sheet";
import { download } from "@/lib/statement";
import { People, ready, type Mark } from "./People";
import { PlanFields, planArgs, planProblem, type PlanDraft } from "./Plan";
import { BATCH, YEAR, inBatches, savePeople } from "./Setup";
import { at, usePayroll, type Member, type Plan } from "./usePayroll";

const count = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const DAY = 86400;
const field = "min-h-11 w-full min-w-0 rounded-full border border-line bg-raised px-4 text-[15px] placeholder:text-muted aria-invalid:border-bad";

export function Manage({ id, n, me, list, onList }: { id: bigint; n: number; me: Address; list: Draft[]; onList: (l: Draft[]) => void }) {
  const p = usePayroll(id), now = useNow(), [adding, setAdding] = useState(false), [names, setNames] = useState<Names>(() => namesOf(me));
  const a = useAccount(), active = p.members?.filter((m) => m.active) ?? [];
  const secrets = useSecrets(active.flatMap((m) => { const last = m.pays.at(-1); return [{ handle: m.usual, contract: D.pay }, { handle: last?.due, contract: D.pay }, { handle: last?.paid, contract: D.pay }]; }));
  if (p.failed) return <Note tone="warn">Couldn&apos;t load this payroll. It retries by itself.</Note>;
  if (!p.plan || !p.members) return <Card><Skeleton rows={5} /></Card>;
  const k = ASSETS.findIndex((t) => t.token.toLowerCase() === p.plan!.token.toLowerCase()), t = ASSETS[k], plan = p.plan;
  const rows: Line[] = active.map((m, i) => ({ m, name: names[m.wallet.toLowerCase()] ?? "", usual: secrets[i * 3]?.value, due: secrets[i * 3 + 1]?.value, paid: secrets[i * 3 + 2]?.value }));
  const total = rows.every((r) => r.usual !== undefined) ? rows.reduce((s, r) => s + r.usual!, 0n) : undefined;
  const keep = (more: Names) => setNames(saveNames(me, more));
  return (
    <>
      <Card className="dark border-0! bg-bg! sm:p-8!">
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
          <Big label={plan.every ? "Next payday" : "Payday"}>{plan.every ? dayText(plan.nextAt) : "When you choose"}</Big>
          <Big label="People">{active.length}</Big>
          <Big label="Usual total"><Private value={total} unit={t.symbol} loading={secrets.some((s) => s.loading)} /></Big>
          <Big label="You have"><Private value={a.balances[k]} unit={t.symbol} loading={a.decrypting} /></Big>
        </div>
        <p className="mt-6 text-sm text-muted">Payroll #{n}. {plan.every ? `${EVERY[plan.every]}${now >= plan.nextAt ? ". It is payday." : "."}` : "No fixed schedule."} Only you can read these amounts, and each person can read their own.</p>
      </Card>
      <div className="grid gap-5 min-[1400px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 content-start gap-5">
          <Pay id={id} plan={plan} rows={rows} t={t} have={a.balances[k]} now={now} onNames={keep} onAdd={() => setAdding(true)} />
          {(adding || list.some((d) => !isBlank(d))) && <Add id={id} me={me} unit={t.symbol} rows={rows} list={list} onList={onList} onNames={keep} onClose={() => { setAdding(false); onList([]); }} />}
        </div>
        <div className="grid content-start items-start gap-5 md:max-[1400px]:grid-cols-2">
          <Schedule key={`${plan.every}-${plan.nextAt}-${plan.open}`} id={id} plan={plan} me={me} />
          <Runs id={id} plan={plan} members={p.members} names={names} unit={t.symbol} />
        </div>
      </div>
    </>
  );
}
const Big = ({ label, children }: { label: string; children: React.ReactNode }) => <div><p className="text-sm text-muted">{label}</p><p className="num mt-1 text-2xl font-extrabold tracking-tight">{children}</p></div>;

type Line = { m: Member; name: string; usual?: bigint; due?: bigint; paid?: bigint };
type Job = { run: number; payday: boolean; usual: Address[]; exact: { wallet: Address; amount: bigint }[] };

/** Runs one pay run in groups. It can be called again after a break: nobody is paid twice and nobody is skipped. */
async function work(x: Flow, id: bigint, token: Address, open: boolean, job: Job, fresh: boolean, onLeft: (left?: Job) => void) {
  const now = await x.read<{ run: number }>({ ...at, functionName: "payroll", args: [id] });
  if (Number(now.run) > job.run || (fresh && Number(now.run) === job.run) || Number(now.run) < job.run - 1) throw new Error("This payroll changed a moment ago. Check who was paid, then try again.");
  let left = job;
  const step = (l: Job) => { left = l; onLeft(l.usual.length + l.exact.length ? l : undefined); };
  if (!fresh && job.exact.length) {
    // The last group may have gone through after this page stopped waiting for it.
    const done = await Promise.all(job.exact.map(async (e) => (await x.read<{ run: number }[]>({ ...at, functionName: "paymentsOf", args: [id, e.wallet] })).some((y) => Number(y.run) === job.run)));
    step({ ...job, exact: job.exact.filter((_, i) => !done[i]) });
  }
  await x.allow(token, D.payroll, "Cipher Payroll", open ? YEAR : 30);
  step(left);
  const groups = Math.ceil(left.usual.length / BATCH) + Math.ceil(left.exact.length / BATCH), label = (i: number) => `Pay run ${job.run} of payroll${groups > 1 ? ` (${i} of ${groups})` : ""}`;
  let i = 0;
  for (const g of inBatches(left.usual)) { await x.send(label(++i), { address: D.payroll, abi: payrollAbi, functionName: "pay", args: [id, job.run, job.payday, g] }); step({ ...left, usual: left.usual.filter((w) => !g.includes(w)) }); }
  for (const g of inBatches(left.exact)) {
    const e = await x.encrypt(D.payroll, g.map((v) => v.amount));
    await x.send(label(++i), { address: D.payroll, abi: payrollAbi, functionName: "payExact", args: [id, job.run, job.payday, g.map((v) => v.wallet), e.handles, e.proof] });
    step({ ...left, exact: left.exact.filter((v) => !g.includes(v)) });
  }
}

function Pay({ id, plan, rows, t, have, now, onNames, onAdd }: { id: bigint; plan: Plan; rows: Line[]; t: (typeof ASSETS)[number]; have?: bigint; now: number; onNames: (n: Names) => void; onAdd: () => void }) {
  const f = useFlow(), { reveal, visible } = usePrivacy(), input = useRef<HTMLInputElement>(null);
  const [extra, setExtra] = useState(false), [flip, setFlip] = useState<Set<string>>(new Set()), [other, setOther] = useState<Record<string, string>>({}), [early, setEarly] = useState(false), [said, setSaid] = useState<string>(), [left, setLeft] = useState<Job>();
  const payday = plan.every > 0 && !extra, away = plan.nextAt - now, soon = !payday || away <= DAY;
  // A payday starts with everyone ticked, an extra run with nobody. `flip` holds the exceptions.
  const on = (r: Line) => flip.has(r.m.wallet) === extra, tick = (who: string[], yes: boolean) => setFlip((s) => { const n = new Set(s); for (const w of who) { if (yes === extra) n.add(w); else n.delete(w); } return n; });
  const chosen = rows.filter(on), typed = (r: Line) => other[r.m.wallet]?.trim() ?? "";
  const bad = chosen.some((r) => typed(r) && !parseAmount(typed(r))), sum = chosen.reduce<bigint | undefined>((s, r) => { const v = typed(r) ? (parseAmount(typed(r)) ?? 0n) : r.usual; return s === undefined || v === undefined ? undefined : s + v; }, 0n);
  const over = sum !== undefined && have !== undefined && sum > have, groups = Math.ceil(chosen.filter((r) => !typed(r)).length / BATCH) + Math.ceil(chosen.filter((r) => typed(r)).length / BATCH);
  /** People the latest payday hasn't reached yet. */
  const missing = plan.dueAt > 0 ? rows.filter((r) => r.m.from <= plan.run && r.m.pays.at(-1)?.run !== plan.run) : [];
  const ok = "Done. The list shows who was paid and whether your balance covered them.";
  const start = (job: Job, fresh: boolean) => f.run(async (x) => { await work(x, id, t.token, plan.open, job, fresh, setLeft); setOther({}); setFlip(new Set()); setEarly(false); void reveal(); return ok; });
  const go = () => start({ run: plan.run + 1, payday, usual: chosen.filter((r) => !typed(r)).map((r) => r.m.wallet), exact: chosen.filter((r) => typed(r)).map((r) => ({ wallet: r.m.wallet, amount: parseAmount(typed(r))! })) }, true);
  const again = (who: Address[]) => start({ run: plan.run, payday: false, usual: who, exact: [] }, false);
  const fill = async (file?: File) => {
    setSaid(undefined);
    if (!file) return;
    try {
      const sheet = pickSheet(await readSheets(file))?.rows ?? [], got = toDrafts(sheet, guess(sheet)).filter((d) => d.wallet && parseAmount(d.amount));
      const mine = new Map(rows.map((r) => [r.m.wallet.toLowerCase(), r.m.wallet])), hit = got.filter((d) => mine.has(d.wallet.toLowerCase())), miss = got.length - hit.length;
      if (!got.length) throw new SheetError("No wallets with amounts found in this file.");
      setOther((o) => ({ ...o, ...Object.fromEntries(hit.map((d) => [mine.get(d.wallet.toLowerCase())!, d.amount])) }));
      tick(hit.map((d) => mine.get(d.wallet.toLowerCase())!), true);
      setSaid(`${count(hit.length)} filled in from ${file.name}.${miss ? ` ${miss} ${miss === 1 ? "wallet" : "wallets"} in it ${miss === 1 ? "isn't" : "aren't"} on this payroll.` : ""}`);
    } catch (e) { setSaid(e instanceof SheetError ? e.message : "This file couldn't be read."); }
    if (input.current) input.current.value = "";
  };
  const cols = "md:grid-cols-[24px_minmax(0,1.2fr)_minmax(0,1.15fr)_minmax(0,136px)_88px]";
  if (!rows.length) return <Card title="Your team"><Empty title="Nobody is on this payroll" action={<Button onClick={onAdd}><UserPlus size={16} aria-hidden />Add people</Button>}>Add the people you want to pay.</Empty></Card>;
  return (
    <Card title="Your team" aside={<div className="flex flex-wrap gap-2"><Button kind="secondary" onClick={() => input.current?.click()}><FileSpreadsheet size={16} aria-hidden />Fill amounts from a sheet</Button><Button kind="secondary" onClick={onAdd}><UserPlus size={16} aria-hidden />Add people</Button></div>}>
      <input ref={input} type="file" aria-label="File with amounts for this pay run" accept=".xlsx,.xlsm,.csv,.tsv,.txt" className="sr-only" tabIndex={-1} onChange={(e) => void fill(e.target.files?.[0])} />
      {plan.every > 0 && <Tabs<"payday" | "extra"> label="Kind of pay run" value={extra ? "extra" : "payday"} onChange={(v) => { setExtra(v === "extra"); setFlip(new Set()); setOther({}); setSaid(undefined); }} items={[["payday", "Payday"], ["extra", "Bonus or extra pay"]]} />}
      <p className="mt-4 text-[15px] text-muted">{payday ? (away <= 0 ? `The payday of ${dayText(plan.nextAt)} is due.` : `The next payday is ${dayText(plan.nextAt)}.`) : ""} {extra ? "An extra run on top of the schedule. Tick who gets it and type how much. Without an amount, they get their usual pay." : "Everyone gets their usual pay. To pay someone a different amount this time, type it next to their name."}</p>
      {said && <p role="status" className="mt-3 text-[15px] font-semibold">{said}</p>}

      <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <div className={cx("mt-5 grid grid-cols-[24px_minmax(0,1fr)] items-center gap-3 border-b border-line pb-2 text-sm font-semibold text-muted", cols)}>
          <input type="checkbox" aria-label="Tick everyone" checked={chosen.length === rows.length} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && chosen.length < rows.length; }} onChange={() => tick(rows.map((r) => r.m.wallet), chosen.length < rows.length)} className="size-5 accent-ink" />
          <span><span className="md:hidden">Everyone</span><span className="max-md:hidden">Who</span></span><span className="max-md:hidden">Usual pay</span><span className="pl-2 max-md:hidden">This time</span><span className="max-md:hidden" />
        </div>
        <ul className="divide-y divide-line">{rows.map((r) => <PersonRow key={r.m.wallet} id={id} r={r} run={plan.run} unit={t.symbol} cols={cols} on={on(r)} other={other[r.m.wallet] ?? ""} busy={f.busy}
          onPick={() => tick([r.m.wallet], !on(r))} onOther={(v) => { setOther((o) => ({ ...o, [r.m.wallet]: v })); if (v.trim()) tick([r.m.wallet], true); }} onName={(v) => onNames({ [r.m.wallet]: v })} onAgain={() => void again([r.m.wallet])} />)}</ul>

        <div className="mt-5 grid gap-4 rounded-[22px] bg-raised p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px]"><b>{count(chosen.length)}</b>, <span className="inline-flex items-center gap-1.5 font-bold"><Private value={sum} unit={t.symbol} /></span> in total{!visible && <button type="button" className="ml-2 font-semibold underline underline-offset-2" onClick={() => void reveal()}>Reveal to check it</button>}</p>
            <Button type="submit" busy={f.busy} disabled={!chosen.length || bad || over || !!left || (!soon && !early)}>{chosen.length ? `Pay ${count(chosen.length)}` : "Tick who to pay"}</Button>
          </div>
          {!soon && <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" checked={early} onChange={(e) => setEarly(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-ink" /><span>Pay the {dayText(plan.nextAt)} payday now, {Math.ceil(away / DAY)} days early. The one after it is {dayText(following(plan.nextAt, plan.every))}.</span></label>}
          {over && <p role="alert" className="text-sm font-semibold text-bad">This is more than you have. Encrypt more {t.symbol}, or untick some people.</p>}
          {sum === undefined && <p className="text-[13px] text-muted">If your balance can&apos;t cover someone, they get nothing and you can pay them again from this list.</p>}
          {groups > 1 && <p className="text-[13px] text-muted">Your wallet asks {groups} times, for up to {BATCH} people each.</p>}
        </div>
      </form>
      {left && !f.busy && <div className="mt-4"><Note tone="warn"><p>Pay run {left.run} stopped before everyone was paid. {count(left.usual.length + left.exact.length)} left.</p><div className="mt-3 flex flex-wrap gap-2"><Button onClick={() => void start(left, false)}>Pay the rest</Button><Button kind="secondary" onClick={() => setLeft(undefined)}>Leave them out</Button></div></Note></div>}
      {!left && !f.busy && missing.length > 0 && missing.length < rows.length && <div className="mt-4"><Note tone="warn"><p>{count(missing.length)} didn&apos;t get the payday of {dayText(plan.dueAt)}: {missing.slice(0, 4).map((r) => r.name || short(r.m.wallet)).join(", ")}{missing.length > 4 && " and others"}.</p><Button kind="secondary" className="mt-3" onClick={() => void again(missing.map((r) => r.m.wallet))}>Pay them that payday</Button></Note></div>}
      <div className="mt-4"><Status state={f.state} /></div>
    </Card>
  );
}

function PersonRow({ id, r, run, unit, cols, on, other, busy, onPick, onOther, onName, onAgain }: { id: bigint; r: Line; run: number; unit: string; cols: string; on: boolean; other: string; busy: boolean; onPick: () => void; onOther: (v: string) => void; onName: (v: string) => void; onAgain: () => void }) {
  const f = useFlow(), [mode, setMode] = useState<"edit" | "remove">(), [name, setName] = useState(r.name), [text, setText] = useState("");
  const who = r.name || short(r.m.wallet), last = r.m.pays.at(-1), gap = r.due !== undefined && r.paid !== undefined && r.paid < r.due, v = text.trim() ? parseAmount(text) : undefined, wrong = !!other.trim() && !parseAmount(other);
  const save = () => {
    if (name.trim() !== r.name) onName(name);
    if (!v) return setMode(undefined);
    void f.run(async (x) => { const e = await x.encrypt(D.payroll, [v]); await x.send("Change pay on payroll", { address: D.payroll, abi: payrollAbi, functionName: "setPeople", args: [id, [r.m.wallet], e.handles, e.proof] }); setText(""); setMode(undefined); return "Saved. It counts from the next pay run."; });
  };
  const icon = "grid size-11 place-items-center rounded-full text-muted hover:bg-raised hover:text-text";
  return (
    <li className="py-3">
      <div className={cx("grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2", cols)}>
        <input type="checkbox" aria-label={`Pay ${who}`} checked={on} onChange={onPick} className="size-5 accent-ink" />
        <div className="min-w-0"><p className="truncate font-bold">{who}</p><p className="num flex flex-wrap items-center gap-x-2 text-sm text-muted">{r.name && short(r.m.wallet)}{last && <span>Last paid {dayText(last.at).replace(/ \d{4}$/, "")}</span>}</p></div>
        <div className="flex justify-end md:order-last"><button type="button" aria-label={`Change ${who}`} aria-expanded={mode === "edit"} onClick={() => { setName(r.name); setMode(mode === "edit" ? undefined : "edit"); }} className={icon}><Pencil size={16} aria-hidden /></button><button type="button" aria-label={`Take ${who} off the payroll`} aria-expanded={mode === "remove"} onClick={() => setMode(mode === "remove" ? undefined : "remove")} className={cx(icon, "hover:text-bad!")}><Trash2 size={16} aria-hidden /></button></div>
        <p className={cx("font-semibold max-md:col-start-2", !!other.trim() && "line-through opacity-50")}><Private value={r.usual} unit={unit} /></p>
        <input aria-label={`Different amount for ${who} this time`} aria-invalid={wrong || undefined} inputMode="decimal" autoComplete="off" placeholder={on ? "Usual" : "Nothing"} value={other} onChange={(e) => onOther(e.target.value)} onBlur={() => { const c = cleanAmount(other); if (c !== other) onOther(c); }} className={cx(field, "num max-md:col-span-2 max-md:col-start-2", !on && "opacity-60")} />
      </div>
      {(gap || (last && r.paid !== undefined)) && <div className="mt-2 flex flex-wrap items-center gap-2 pl-9">{gap ? <Badge tone="gold">Not covered in run {last!.run}</Badge> : <Badge tone="ok">Paid {fmt(r.paid!, 6, 6)} {unit}</Badge>}{gap && (last!.run === run ? <Button kind="secondary" busy={busy} onClick={onAgain}>Pay what is missing</Button> : <span className="text-[13px] text-muted">Add it to an extra run.</span>)}</div>}
      {mode === "edit" && <div className="mt-3 grid gap-3 rounded-[22px] bg-raised p-4 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-semibold"><span className="pl-1">Name, only for you</span><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" className={cx(field, "bg-surface! font-normal")} /></label><label className="grid gap-1.5 text-sm font-semibold"><span className="pl-1">New usual pay in {unit}</span><input value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" autoComplete="off" placeholder="Leave empty to keep it" aria-invalid={v === null || undefined} className={cx(field, "num bg-surface! font-normal")} /></label><div className="flex flex-wrap gap-2 sm:col-span-2"><Button busy={f.busy} disabled={v === null || (!v && name.trim() === r.name)} onClick={save}>Save</Button><Button kind="secondary" disabled={f.busy} onClick={() => setMode(undefined)}>Cancel</Button></div></div>}
      {mode === "remove" && <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[22px] bg-raised p-4 text-[15px]"><p className="min-w-0 flex-1">Stop paying {who}? They keep their past payslips.</p><Button busy={f.busy} onClick={() => void f.run(async (x) => { await x.send("Take off payroll", { address: D.payroll, abi: payrollAbi, functionName: "remove", args: [id, [r.m.wallet]] }); return `${who} is off the payroll.`; })}>Take off</Button><Button kind="secondary" disabled={f.busy} onClick={() => setMode(undefined)}>Keep</Button></div>}
      <div className={cx(f.state.status !== "idle" && "mt-3")}><Status state={f.state} /></div>
    </li>
  );
}

function Add({ id, me, unit, rows, list, onList, onNames, onClose }: { id: bigint; me: Address; unit: string; rows: Line[]; list: Draft[]; onList: (l: Draft[]) => void; onNames: (n: Names) => void; onClose: () => void }) {
  const f = useFlow(), on = new Map(rows.map((r) => [r.m.wallet.toLowerCase(), r]));
  const mark = (d: Draft): Mark | undefined => {
    const r = on.get(d.wallet.trim().toLowerCase());
    if (!r) return undefined;
    return r.usual !== undefined && r.usual === parseAmount(d.amount) ? { text: "Already on the payroll with this pay" } : { text: "Already on the payroll. This changes their usual pay.", tone: "gold" };
  };
  const people = list.filter((d) => !isBlank(d)), same = (d: Draft) => mark(d)?.tone === undefined && on.has(d.wallet.trim().toLowerCase());
  const go = () => f.run(async (x) => {
    onNames(Object.fromEntries(people.filter((d) => d.name.trim()).map((d) => [d.wallet.trim(), d.name])));
    let rest = people.filter((d) => !same(d));
    if (rest.length) await savePeople(x, id, rest, (done) => { rest = rest.filter((d) => !done.includes(d)); onList(rest); });
    onList([]);
    return "Saved. They are in the list above and count from the next pay run.";
  });
  return (
    <Card title="Add people" aside={<Button kind="quiet" disabled={f.busy} onClick={onClose}>Close</Button>}>
      <People me={me} unit={unit} list={list.length ? list : [draft()]} onChange={onList} mark={mark} />
      <div className="mt-5 flex flex-wrap items-center gap-3"><Button busy={f.busy} disabled={!ready(list, me)} onClick={() => void go()}>Save {people.length > 0 ? count(people.length) : ""}</Button>{people.length > BATCH && <p className="text-[13px] text-muted">Your wallet asks {Math.ceil(people.length / BATCH)} times, for up to {BATCH} people each.</p>}</div>
      <div className="mt-4"><Status state={f.state} /></div>
    </Card>
  );
}

function Schedule({ id, plan, me }: { id: bigint; plan: Plan; me: Address }) {
  const f = useFlow(), now = useNow(), [edit, setEdit] = useState(false), [d, setD] = useState<PlanDraft>({ every: plan.every, date: plan.nextAt ? toDate(plan.nextAt) : "", open: plan.open });
  const allowed = useReadContract({ address: plan.token, abi: tokenAbi, functionName: "isOperator", args: [me, D.payroll], chainId: CHAIN_ID, query: { enabled: plan.open, refetchInterval: 15_000 } });
  const url = `${window.location.origin}/payroll`;
  return (
    <Card title="Schedule" aside={!edit && <Button kind="quiet" className="px-2!" onClick={() => setEdit(true)}>Change</Button>}>
      {edit ? (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => {
          if (d.every && d.open) await x.allow(plan.token, D.payroll, "Cipher Payroll", YEAR);
          await x.send("Change payroll schedule", { address: D.payroll, abi: payrollAbi, functionName: "setPlan", args: [id, ...planArgs(d)] });
          setEdit(false); return "Schedule changed.";
        }); }}>
          <PlanFields value={d} onChange={setD} />
          <div className="flex flex-wrap gap-2"><Button type="submit" busy={f.busy} disabled={!!planProblem(d, now)}>Save</Button><Button kind="secondary" disabled={f.busy} onClick={() => setEdit(false)}>Cancel</Button></div>
        </form>
      ) : (
        <>
          <div className="divide-y divide-line"><Row label="How often">{EVERY[plan.every]}</Row>{plan.every > 0 && <><Row label="Next payday">{dayText(plan.nextAt)}</Row><Row label="Team can collect it">{plan.open ? "Yes" : "No"}</Row></>}</div>
          {plan.open && allowed.data === false && <div className="mt-3"><Note tone="warn"><p>Cipher Payroll may not move your tokens right now, so your team can&apos;t collect their pay.</p><Button kind="secondary" className="mt-3" busy={f.busy} onClick={() => void f.run(async (x) => { await x.allow(plan.token, D.payroll, "Cipher Payroll", YEAR); return "Allowed for a year. You can end it in Settings."; })}>Allow it again</Button></Note></div>}
          <div className="mt-4 flex flex-wrap gap-2">
            {plan.every > 0 && <Button kind="secondary" onClick={() => download(calendar(id, plan.nextAt, plan.every, url), "payday.ics", "text/calendar")}><CalendarPlus size={16} aria-hidden />Add to my calendar</Button>}
            <CopyButton text={url} label="Copy link for your team" done="Link copied" blocked="Your browser blocked copying." kind="secondary" />
          </div>
          <p className="mt-3 text-[13px] text-muted">Your team opens the link with their own wallet to see their pay and payslips.</p>
        </>
      )}
      <div className={cx(f.state.status !== "idle" && "mt-4")}><Status state={f.state} /></div>
    </Card>
  );
}

function Runs({ id, plan, members, names, unit }: { id: bigint; plan: Plan; members: Member[]; names: Names; unit: string }) {
  const { reveal, read, hold } = usePrivacy(), [busy, setBusy] = useState<string>(), [error, setError] = useState<string>(), [all, setAll] = useState(false);
  const runs = new Map<number, { m: Member; p: Member["pays"][number] }[]>();
  for (const m of members) for (const p of m.pays) runs.set(p.run, [...(runs.get(p.run) ?? []), { m, p }]);
  const list = [...runs].sort((a, b) => b[0] - a[0]), shown = all ? list : list.slice(0, 5), name = (m: Member) => names[m.wallet.toLowerCase()] ?? "";
  const save = async (run: number, kind: "csv" | "slips") => {
    const rows = runs.get(run)!, release = hold();
    setBusy(`${run}${kind}`); setError(undefined);
    try {
      if (!(await reveal())) return;
      const get = (h: Hex) => read(h, D.pay).catch(() => undefined), got = await Promise.all(rows.map(async ({ m, p }) => { const [due, paid] = await Promise.all([get(p.due), get(p.paid)]); return { name: name(m), wallet: m.wallet, run, at: p.at, due, paid }; }));
      if (kind === "csv") return download(runCsv(got, unit), `payroll-run-${run}.csv`, "text/csv");
      // One file to print: a page for each person.
      const pages = got.map((g) => payslip({ name: g.name, to: g.wallet, from: plan.admin, run, at: g.at, due: g.due, paid: g.paid, unit, id, contract: D.payroll }));
      const body = pages.map((h) => `<section>${/<body>([\s\S]*)<\/body>/.exec(h)![1]}</section>`).join("");
      download(pages[0].replace(/<body>[\s\S]*<\/body>/, () => `<body>${body}</body>`).replace("</style>", "section{break-after:page;padding-bottom:60px}</style>"), `payslips-run-${run}.html`, "text/html");
    } catch (e) { setError(explain(e)); } finally { setBusy(undefined); release(); }
  };
  return (
    <Card title="Pay runs">
      {!list.length ? <Empty title="Nobody paid yet">Each pay run appears here with its payslips.</Empty> : <ul className="divide-y divide-line">{shown.map(([run, rows]) => (
        <li key={run} className="grid gap-2 py-3 first:pt-0"><div><p className="font-bold">Pay run {run}</p><p className="num text-sm text-muted">{dayText(Math.min(...rows.map((r) => r.p.at)))}, {count(rows.length)}</p></div>
          <div className="flex flex-wrap gap-2"><Button kind="secondary" className="px-4! text-sm!" busy={busy === `${run}slips`} onClick={() => void save(run, "slips")}><Download size={15} aria-hidden />Payslips</Button><Button kind="secondary" className="px-4! text-sm!" busy={busy === `${run}csv`} onClick={() => void save(run, "csv")}><Download size={15} aria-hidden />Sheet (CSV)</Button></div></li>
      ))}</ul>}
      {list.length > shown.length && <Button kind="quiet" className="px-0!" onClick={() => setAll(true)}>Show all {list.length}</Button>}
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      {list.length > 0 && <p className="mt-3 text-[13px] text-muted">These files aren&apos;t encrypted. Keep them somewhere safe.</p>}
    </Card>
  );
}
