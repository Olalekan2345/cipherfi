"use client";
import { useState } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import { pilotAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { AmountField, Badge, Button, Card, Empty, Note, Private, Row, SelectField, Status, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { D } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { checkAddress, parseAmount, short, span, when } from "@/lib/format";
import { parseIntent } from "@/lib/intent";

const ACTIONS: [string, string][] = [["0", "Repay my loan"], ["1", "Save to a goal"], ["2", "Pay someone"]];
const EVERY: [string, string][] = [["300", "5 minutes"], ["3600", "Hour"], ["86400", "Day"], ["604800", "Week"], ["1209600", "2 weeks"], ["2592000", "30 days"]];
export default function Strategies() {
  return <Page app="strategies"><Gate app="strategies"><Body /></Gate></Page>;
}
function Body() {
  const a = useAccount();
  const stopped = useReadContract({ address: D.pilot, abi: pilotAbi, functionName: "stopped", args: [a.address!], chainId: CHAIN_ID, query: { enabled: !!a.address } });
  const ids = useReadContract({ address: D.pilot, abi: pilotAbi, functionName: "mandatesOf", args: [a.address!], chainId: CHAIN_ID, query: { enabled: !!a.address, refetchInterval: 15_000 } });
  const recent = (ids.data ?? []).slice(-20).reverse();
  const list = useReadContracts({ allowFailure: false, contracts: recent.map((id) => ({ address: D.pilot, abi: pilotAbi, functionName: "mandate", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: recent.length > 0, refetchInterval: 15_000 } });
  const f = useFlow();
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Builder goals={a.goals.items.map((g) => [String(g.id), `Goal #${g.n}`])} />
      <div className="grid content-start gap-5">
        <Card title="Your strategies" aside={recent.length > 0 && stopped.data !== undefined && <Button kind="secondary" busy={f.busy} onClick={() => f.run(async (x) => { await x.send(stopped.data ? "Resume strategies" : "Stop all strategies", { address: D.pilot, abi: pilotAbi, functionName: "setStopped", args: [!stopped.data] }); return stopped.data ? "Strategies can run again." : "Everything is stopped."; })}>{stopped.data ? "Resume all" : "Stop all"}</Button>}>
          <Status state={f.state} />
          {!list.data?.length ? <Empty title={ids.isLoading || list.isLoading ? "Loading" : "No strategies yet"} /> : <ul className="divide-y divide-line">{list.data.map((m, i) => <Mandate key={String(recent[i])} id={recent[i]} m={m} goal={a.goals.items.find((g) => g.id === m.goalId)?.n} stopped={!!stopped.data} />)}</ul>}
        </Card>
        <Note>Anyone can trigger a run that is due, including the open-source keeper script. A missed run is skipped, not caught up. There is no custody and no bot with special powers.</Note>
      </div>
    </div>
  );
}
function Builder({ goals }: { goals: [string, string][] }) {
  const [say, setSay] = useState(""), [msg, setMsg] = useState("");
  const [action, setAction] = useState("0"), [amount, setAmount] = useState(""), [budget, setBudget] = useState(""), [every, setEvery] = useState("604800"), [days, setDays] = useState("30"), [to, setTo] = useState(""), [goal, setGoal] = useState("");
  const f = useFlow();
  const per = amount ? parseAmount(amount) : undefined, tot = budget ? parseAmount(budget) : undefined, w = checkAddress(to), d = Number(days);
  const g = goals.some(([id]) => id === goal) ? goal : (goals[0]?.[0] ?? ""); // another wallet may be connected now
  const badDays = !(d > 0 && d <= 365) ? "Between 1 and 365 days." : undefined;
  const ok = per && tot && !badDays && (action !== "2" || w) && (action !== "1" || g);
  const read = () => {
    const r = parseIntent(say);
    if (!r.ok) return setMsg(r.missing);
    const i = r.intent, named = i.goal ? goals[i.goal - 1]?.[0] : undefined;
    if (i.goal && !named) return setMsg(`This wallet has no goal #${i.goal}. Create it in Vaults, or use another number.`);
    setAction(String(i.action)); setAmount(i.amount); setDays(String(Math.min(365, i.days))); setTo(i.recipient ?? "");
    setEvery(EVERY.some(([s]) => s === String(i.interval)) ? String(i.interval) : EVERY.reduce((b, [s]) => Math.abs(Number(s) - i.interval) < Math.abs(Number(b) - i.interval) ? s : b, "604800"));
    setBudget(i.budget ?? ""); if (named) setGoal(named);
    setMsg(i.budget ? "Filled in below. Check every field before you approve." : "Filled in below. Now set a total budget, then check every field.");
  };
  const go = () => f.run(async (x) => {
    await x.allow(D.cUSDC, D.pilot, "Cipher Pilot");
    const e = await x.encrypt(D.pilot, [per!, tot!]);
    await x.send("Approve strategy", { address: D.pilot, abi: pilotAbi, functionName: "create", args: [Number(action), Number(every), Math.floor(Date.now() / 1000) + d * 86400, action === "1" ? BigInt(g) : 0n, action === "2" ? w : "0x0000000000000000000000000000000000000000", e.handles[0], e.handles[1], e.proof] });
    return "Approved. The first run is due now.";
  });
  return (
    <Card title="New strategy">
      <div className="grid gap-3 border-b border-line pb-5">
        <TextField label="Describe it" value={say} onChange={setSay} placeholder="Repay 50 every week, up to 500" hint="Read by a small parser in this browser. Nothing you type is sent anywhere." />
        <Button kind="secondary" className="justify-self-start" disabled={!say.trim()} onClick={read}>Fill in the form</Button>
        <p aria-live="polite" className="text-sm text-gold empty:hidden">{msg}</p>
      </div>
      <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <SelectField label="Job" value={action} onChange={setAction} options={ACTIONS} hint={action === "0" ? "Stops by itself when the debt is gone." : action === "1" ? "Stops by itself when the goal is met." : undefined} />
        {action === "1" && (goals.length ? <SelectField label="Goal" value={g} onChange={setGoal} options={goals} /> : <Note>Create a goal in Vaults first.</Note>)}
        {action === "2" && <TextField label="Recipient" value={to} onChange={setTo} placeholder="0x…" error={to && !w ? "That isn't a wallet address." : undefined} />}
        <div className="grid gap-4 sm:grid-cols-2"><AmountField label="Each run" unit="cUSDC" value={amount} onChange={setAmount} error={per === null ? "Enter a positive amount." : undefined} /><AmountField label="Total budget" unit="cUSDC" value={budget} onChange={setBudget} error={tot === null ? "Enter a positive amount." : undefined} /></div>
        <div className="grid gap-4 sm:grid-cols-2"><SelectField label="Every" value={every} onChange={setEvery} options={EVERY} /><TextField label="Ends after (days)" value={days} onChange={setDays} error={badDays} /></div>
        <p className="text-[13px] text-muted">Amounts are encrypted. The job, schedule and recipient are public.</p>
        <Button type="submit" busy={f.busy} disabled={!ok}>Approve strategy</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}
type M = { action: number; active: boolean; interval: number; nextAt: number; expiresAt: number; runs: number; goalId: bigint; recipient: string; perRun: `0x${string}`; budgetLeft: `0x${string}`; lastMoved: `0x${string}` };
function Mandate({ id, m, goal, stopped }: { id: bigint; m: M; goal: number | undefined; stopped: boolean }) {
  const f = useFlow(), now = useNow();
  const s = useSecrets([m.perRun, m.budgetLeft, m.lastMoved].map((handle) => ({ handle, contract: D.pilot })));
  const over = m.expiresAt <= now, due = m.active && !stopped && !over && m.nextAt <= now;
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-bold">{ACTIONS[m.action][1]}{m.action === 1 && goal && ` #${goal}`}{m.action === 2 && <span className="num"> {short(m.recipient)}</span>}</p>{!m.active ? <Badge>Ended by you</Badge> : over ? <Badge>Finished</Badge> : stopped ? <Badge tone="gold">Stopped</Badge> : due ? <Badge tone="gold">Due now</Badge> : <Badge tone="ok">Next in {span(m.nextAt - now)}</Badge>}</div>
      <div className="my-2 divide-y divide-line"><Row label="Each run"><Private value={s[0].value} unit="cUSDC" /></Row><Row label="Budget left"><Private value={s[1].value} unit="cUSDC" /></Row>{m.runs > 0 && <Row label={`Last of ${m.runs} ${m.runs === 1 ? "run" : "runs"} moved`}><Private value={s[2].value} unit="cUSDC" /></Row>}<Row label="Ends"><span className="num">{when(m.expiresAt)}</span></Row></div>
      <div className="flex flex-wrap gap-2">{due && <Button busy={f.busy} onClick={() => f.run(async (x) => { const rc = await x.send("Run strategy", { address: D.pilot, abi: pilotAbi, functionName: "run", args: [id] }); return x.settle(rc, D.cUSDC, "Nothing moved: the budget is spent, the job is finished, or your balance was too low."); })}>Run now</Button>}{m.active && !over && <Button kind="secondary" disabled={f.busy} onClick={() => f.run(async (x) => { await x.send("End strategy", { address: D.pilot, abi: pilotAbi, functionName: "revoke", args: [id] }); return "Ended."; })}>End</Button>}</div>
      <div className="mt-3"><Status state={f.state} /></div>
    </li>
  );
}
