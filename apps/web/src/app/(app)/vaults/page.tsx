"use client";
import { useState } from "react";
import { vaultAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { AmountField, Badge, Button, Card, Empty, Note, Private, SelectField, Skeleton, Status, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { MAX64 } from "@/lib/config";
import { D } from "@/lib/contracts";
import { useAccount, useGoals } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { bps, checkAddress, fmt, parseAmount, when } from "@/lib/format";

const KINDS = ["General savings", "Emergency fund", "Home", "Travel", "Investing"];
export default function Vaults() {
  return <Page title="Vaults" intro="Save towards a private target. Deposits are lent through Cipher Lend, so the interest is what real borrowers pay."><Gate what="save"><Body /></Gate></Page>;
}
function Body() {
  const a = useAccount(), g = a.goals;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-5">
        {g.loading ? <Skeleton /> : !g.items.length ? <Card><Empty title="No goals yet">Create one to start. The target you set is encrypted before it leaves your browser.</Empty></Card> : g.items.map((x) => <Goal key={String(x.id)} g={x} wallet={a.balances[0]} />)}
        {g.failed && <Note tone="warn">Couldn&apos;t load your goals. It retries by itself.</Note>}
      </div>
      <div className="grid content-start gap-5"><Create /><Note>Current supply rate {a.market.supplyBps === undefined ? "–" : bps(a.market.supplyBps)}. It changes with the pool. Withdrawals need free cash in the pool.</Note></div>
    </div>
  );
}
function Create() {
  const [kind, setKind] = useState("0"), [text, setText] = useState(""), [date, setDate] = useState("");
  const f = useFlow(), now = useNow();
  const v = text ? parseAmount(text) : undefined;
  const lock = date ? Math.floor(new Date(`${date}T00:00:00`).getTime() / 1000) : 0;
  const bad = lock && (lock <= now || lock > now + 3650 * 86400) ? "Pick a date in the next 10 years." : undefined;
  return (
    <Card title="New goal">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => { const enc = await x.encrypt(D.vault, [v!]); await x.send("Create goal", { address: D.vault, abi: vaultAbi, functionName: "createGoal", args: [Number(kind), lock, enc.handles[0], enc.proof] }); setText(""); return "Goal created. Its target is encrypted."; }); }}>
        <SelectField label="Purpose" value={kind} onChange={setKind} options={KINDS.map((k, i) => [String(i), k])} hint="This label is public." />
        <AmountField label="Target" unit="cUSDC" value={text} onChange={setText} error={v === null ? "Enter a positive amount." : undefined} hint="Private to you." />
        <TextField label="Lock until (optional)" type="date" value={date} onChange={setDate} error={bad} hint="You can't withdraw before this date, even in an emergency." />
        <Button type="submit" busy={f.busy} disabled={!v || !!bad}>Create goal</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}
function Goal({ g, wallet }: { g: ReturnType<typeof useGoals>["items"][number]; wallet?: bigint }) {
  const [text, setText] = useState(""), [viewer, setViewer] = useState("");
  const f = useFlow(), now = useNow();
  const v = text ? parseAmount(text) : undefined, w = checkAddress(viewer), locked = g.unlockAt > now;
  const pct = g.saved !== undefined && g.target ? Math.min(100, Number((g.saved * 1000n) / g.target) / 10) : undefined;
  const move = (kind: "deposit" | "withdraw") => f.run(async (x) => {
    if (kind === "deposit") await x.allow(D.cUSDC, D.vault, "Cipher Vault");
    const e = await x.encrypt(D.vault, [kind === "withdraw" && g.saved !== undefined && v! >= g.saved ? MAX64 : v!]);
    const rc = await x.send(kind === "deposit" ? "Add to goal" : "Withdraw from goal", { address: D.vault, abi: vaultAbi, functionName: kind, args: [g.id, e.handles[0], e.proof] });
    setText("");
    return x.settle(rc, D.cUSDC, kind === "deposit" ? "Nothing moved: your cUSDC balance was too low." : "Nothing moved: the goal is empty, or the pool's cash is lent out.", kind === "deposit" ? "out" : "in");
  });
  return (
    <Card title={`${KINDS[g.category]} #${g.id}`} aside={locked ? <Badge tone="gold">Locked until {when(g.unlockAt)}</Badge> : g.checkedAt ? <Badge tone={g.reached ? "ok" : "muted"}>{g.reached === undefined ? "Result encrypted" : g.reached ? "Target met at last check" : "Not met at last check"}</Badge> : undefined}>
      <p className="text-2xl font-semibold"><Private value={g.saved} unit="cUSDC" /></p>
      <p className="mt-1 text-sm text-muted">Target <Private value={g.target} />{pct !== undefined && <span className="num">, {pct}% there</span>}</p>
      {pct !== undefined && <div className="mt-3 h-2 overflow-hidden rounded bg-raised" aria-hidden><div className="h-full bg-gold" style={{ width: `${pct}%` }} /></div>}
      <div className="mt-5 grid gap-3">
        <AmountField label="Amount" unit="cUSDC" value={text} onChange={setText} error={v === null ? "Enter a positive amount." : undefined} hint={wallet === undefined ? undefined : `${fmt(wallet)} cUSDC in your encrypted balance`} />
        <div className="flex flex-wrap gap-2"><Button busy={f.busy} disabled={!v} onClick={() => void move("deposit")}>Add</Button><Button kind="secondary" disabled={f.busy || !v || locked} onClick={() => void move("withdraw")}>Withdraw</Button><Button kind="secondary" disabled={f.busy} onClick={() => f.run(async (x) => { await x.send("Check goal", { address: D.vault, abi: vaultAbi, functionName: "checkGoal", args: [g.id] }); return "Checked under encryption. Reveal your values to read the answer."; })}>Check target</Button></div>
        <Status state={f.state} />
        {g.checkedAt > 0 && <details className="text-sm"><summary className="min-h-10 py-2 text-muted">Show the yes or no to someone</summary><form className="mt-2 grid gap-3" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => { await x.send("Share result", { address: D.vault, abi: vaultAbi, functionName: "shareGoal", args: [g.id, w] }); return "Shared. They can decrypt the yes or no, not your balance or target."; }); }}><TextField label="Wallet address" value={viewer} onChange={setViewer} placeholder="0x…" error={viewer && !w ? "That isn't a wallet address." : undefined} hint="This can't be taken back." /><Button type="submit" kind="secondary" disabled={!w || f.busy}>Share the answer</Button></form></details>}
      </div>
    </Card>
  );
}
