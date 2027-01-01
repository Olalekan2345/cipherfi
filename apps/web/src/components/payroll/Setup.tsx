"use client";
import { useRef, useState } from "react";
import { parseEventLogs, type Address } from "viem";
import { payrollAbi } from "@/generated/abis";
import { Button, Card, SelectField, Status } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { ASSETS, D } from "@/lib/contracts";
import { useFlow, type Flow } from "@/lib/flow";
import { ASSET_OPTIONS } from "@/lib/form";
import { parseAmount } from "@/lib/format";
import { draft, isBlank, saveNames, walletOf, type Draft } from "@/lib/roster";
import { People, ready } from "./People";
import { PlanFields, planArgs, planProblem, type PlanDraft } from "./Plan";

/** People one transaction can hold. The contract has the same limit. */
export const BATCH = 16;
export const inBatches = <T,>(l: T[]) => Array.from({ length: Math.ceil(l.length / BATCH) }, (_, i) => l.slice(i * BATCH, (i + 1) * BATCH));
export const YEAR = 365;

/** Saves people with their encrypted pay. `onSaved` runs after each confirmed group, so a retry never repeats one. */
export async function savePeople(x: Flow, id: bigint, people: Draft[], onSaved: (done: Draft[]) => void) {
  const groups = inBatches(people);
  for (const [i, g] of groups.entries()) {
    const e = await x.encrypt(D.payroll, g.map((d) => parseAmount(d.amount)!));
    await x.send(`Save people on payroll${groups.length > 1 ? ` (${i + 1} of ${groups.length})` : ""}`, { address: D.payroll, abi: payrollAbi, functionName: "setPeople", args: [id, g.map(walletOf), e.handles, e.proof] });
    onSaved(g);
  }
}

/** `onStart` keeps this screen open while the remaining groups are saved, although the payroll exists by then. */
export function Setup({ me, list, onList, onStart, onDone, back }: { me: Address; list: Draft[]; onList: (l: Draft[]) => void; onStart: () => void; onDone: (id: bigint) => void; back?: () => void }) {
  const f = useFlow(), now = useNow(), [key, setKey] = useState("USDC"), [plan, setPlan] = useState<PlanDraft>({ every: 3, date: "", open: false });
  const t = ASSETS.find((x) => x.key === key)!, people = list.filter((d) => !isBlank(d)), made = useRef<bigint>(undefined), groups = Math.ceil(people.length / BATCH);
  const go = () => f.run(async (x) => {
    onStart();
    let rest = people;
    const saved = (done: Draft[]) => { saveNames(me, Object.fromEntries(done.map((d) => [d.wallet.trim(), d.name]))); rest = rest.filter((d) => !done.includes(d)); onList(rest); };
    if (plan.every && plan.open) await x.allow(t.token, D.payroll, "Cipher Payroll", YEAR);
    if (made.current === undefined) {
      const first = rest.slice(0, BATCH), e = await x.encrypt(D.payroll, first.map((d) => parseAmount(d.amount)!));
      const rc = await x.send(`Create payroll${groups > 1 ? ` (1 of ${groups})` : ""}`, { address: D.payroll, abi: payrollAbi, functionName: "create", args: [t.token, ...planArgs(plan), first.map(walletOf), e.handles, e.proof] });
      made.current = parseEventLogs({ abi: payrollAbi, eventName: "PayrollCreated", logs: rc.logs })[0]?.args.id;
      saved(first);
    }
    const id = made.current;
    if (id === undefined) return "Payroll created. It appears here in a few seconds.";
    if (rest.length) await savePeople(x, id, rest, saved);
    made.current = undefined;
    onDone(id);
    return "Payroll created.";
  });
  return (
    <div className="grid gap-5 min-[1400px]:grid-cols-[minmax(0,1fr)_340px]">
      <Card title="Who gets paid"><People me={me} unit={t.symbol} list={list.length ? list : [draft()]} onChange={onList} /></Card>
      <div className="grid content-start gap-5">
        <Card title="How you pay">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
            <SelectField label="Token" token={t.symbol} value={key} onChange={setKey} options={ASSET_OPTIONS} />
            <PlanFields value={plan} onChange={setPlan} />
            <div className="flex flex-wrap gap-2"><Button type="submit" busy={f.busy} disabled={!ready(list, me) || !!planProblem(plan, now)}>Create payroll</Button>{back && <Button kind="secondary" disabled={f.busy} onClick={back}>Back</Button>}</div>
            <p className="text-[13px] text-muted">{groups > 1 ? `Your wallet asks ${groups} times, for up to ${BATCH} people each. ` : ""}Creating it moves no money.</p>
            <Status state={f.state} />
          </form>
        </Card>
        <Card title="What stays private"><ul className="grid gap-3 text-[15px] text-muted"><li>Every amount is encrypted on this device before it is sent. You can read all of them. Each person can read only their own.</li><li>Names never go on chain. They stay in this browser.</li><li>Everyone can see your wallet, the wallets you pay, and when.</li></ul></Card>
      </div>
    </div>
  );
}
