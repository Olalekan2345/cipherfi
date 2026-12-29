"use client";
import { useState } from "react";
import { keccak256, parseEventLogs, toHex, type Address, type Hex } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { treasuryAbi } from "@/generated/abis";
import { Gate, NewModule, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { Token, TokenIcon } from "@/components/Token";
import { AmountField, Badge, Button, Card, Empty, Note, Private, Row, SelectField, Skeleton, Status, Tabs, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D, assetByToken, extras } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { ASSET_OPTIONS, addressError, amountError } from "@/lib/form";
import { checkAddress, fmt, parseAmount, short, span, when } from "@/lib/format";
import { nth, tag } from "@/lib/numbers";

const PERIOD = 30 * 86400, MAX = 8;
type Account = ReturnType<typeof useAccount>;
type Team = { name: string; needed: number; members: readonly Address[] };
type Pot = { limited: boolean; since: number; balance: Hex; limit: Hex; spent: Hex };
type Proposal = { teamId: bigint; kind: number; state: number; by: Address; createdAt: number; token: Address; to: Address; leaving: Address; memoHash: Hex; amount: Hex; paid: Hex };
const same = (x: string, y?: string) => x.toLowerCase() === y?.toLowerCase();

export default function TeamPage() {
  return <Page app="team"><NewModule><Gate app="team"><Body /></Gate></NewModule></Page>;
}
function Body() {
  const a = useAccount(), [picked, setPicked] = useState<bigint>(), [adding, setAdding] = useState(false);
  const ids = useReadContract({ address: D.treasury, abi: treasuryAbi, functionName: "teamsOf", args: [a.address!], chainId: CHAIN_ID, query: { enabled: extras && !!a.address, refetchInterval: 15_000 } });
  const list = ids.data ?? [];
  const teams = useReadContracts({ allowFailure: false, contracts: list.map((id) => ({ address: D.treasury, abi: treasuryAbi, functionName: "team", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: list.length > 0, refetchInterval: 15_000 } });
  const i = Math.max(0, list.findIndex((x) => x === picked)), team = teams.data?.[i] as Team | undefined;
  if (ids.isLoading || (list.length > 0 && teams.isLoading)) return <Card title="Your teams"><Skeleton /></Card>;
  if (ids.isError || teams.isError) return <Note tone="warn">Couldn&apos;t load your teams. It retries by itself.</Note>;
  if (!team || adding) return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Create me={a.address!} onDone={(id) => { setPicked(id); setAdding(false); }} back={team ? () => setAdding(false) : undefined} />
      <Card title="How it works"><ul className="grid gap-3 text-[15px] text-muted"><li>The team holds the money together. No single person can move it.</li><li>One member proposes a payment. It goes out when enough members approve.</li><li>All members can read the amounts. Nobody outside can.</li><li>Everyone can see who is in the team, who gets paid and who approved.</li></ul></Card>
    </div>
  );
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {list.length > 1 ? <div className="w-full sm:w-80"><SelectField label="Team" value={String(list[i])} onChange={(v) => setPicked(BigInt(v))} options={list.map((id, k) => [String(id), `${(teams.data?.[k] as Team | undefined)?.name ?? "Team"} (#${k + 1})`])} /></div> : <p className="text-2xl font-extrabold tracking-tight">{team.name} <span className="num text-base font-normal text-muted">#{i + 1}</span></p>}
        <Button kind="secondary" onClick={() => setAdding(true)}>Start another team</Button>
      </div>
      <Treasury key={String(list[i])} id={list[i]} team={team} a={a} />
    </>
  );
}

function Create({ me, onDone, back }: { me: Address; onDone: (id: bigint) => void; back?: () => void }) {
  const f = useFlow(), [name, setName] = useState(""), [others, setOthers] = useState([""]), [needed, setNeeded] = useState("2");
  const parsed = others.map(checkAddress), size = others.length + 1, long = new TextEncoder().encode(name.trim()).length > 40;
  const problem = (k: number) => addressError(others[k], me) ?? (parsed[k] && parsed.findIndex((x) => x && same(x, parsed[k]!)) !== k ? "Already in the list." : undefined);
  const go = () => f.run(async (x) => {
    const rc = await x.send("Create team", { address: D.treasury, abi: treasuryAbi, functionName: "create", args: [name.trim(), [x.address, ...parsed], Number(needed)] });
    const log = parseEventLogs({ abi: treasuryAbi, eventName: "TeamCreated", logs: rc.logs })[0];
    if (log) onDone(log.args.teamId);
    return "Team created. Add money to start.";
  });
  return (
    <Card title="Start a team">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <TextField label="Team name" value={name} onChange={setName} error={long ? "Use at most 40 characters." : undefined} hint="Public on chain." />
        <p className="pl-1 text-sm"><span className="font-semibold">Member 1</span><span className="block text-muted">You, {short(me)}</span></p>
        {others.map((o, k) => <div key={k} className="grid gap-1"><TextField label={`Member ${k + 2}`} value={o} onChange={(v) => setOthers((s) => s.map((y, j) => (j === k ? v : y)))} placeholder="0x…" error={problem(k)} />{others.length > 1 && <Button kind="quiet" className="justify-self-start" onClick={() => { setOthers((s) => s.filter((_, j) => j !== k)); setNeeded((n) => String(Math.min(Number(n), size - 1))); }}>Remove member {k + 2}</Button>}</div>)}
        {size < MAX && <Button kind="quiet" className="justify-self-start" onClick={() => setOthers((s) => [...s, ""])}>Add another member</Button>}
        <SelectField label="Approvals needed" value={needed} onChange={setNeeded} options={Array.from({ length: size - 1 }, (_, k) => [String(k + 2), `${k + 2} of ${size}`])} hint="This can't be changed later. Leave room for someone who loses their wallet." />
        <div className="flex flex-wrap gap-2"><Button type="submit" busy={f.busy} disabled={!name.trim() || long || others.some((_, k) => !parsed[k] || !!problem(k))}>Create team</Button>{back && <Button kind="secondary" disabled={f.busy} onClick={back}>Back</Button>}</div>
        <Status state={f.state} />
      </form>
    </Card>
  );
}

function Treasury({ id, team, a }: { id: bigint; team: Team; a: Account }) {
  const now = useNow(), live = { refetchInterval: 15_000 };
  const pots = useReadContracts({ allowFailure: false, contracts: ASSETS.map((t) => ({ address: D.treasury, abi: treasuryAbi, functionName: "pot", args: [id, t.token], chainId: CHAIN_ID }) as const), query: live });
  const all = useReadContract({ address: D.treasury, abi: treasuryAbi, functionName: "proposalsOf", args: [id], chainId: CHAIN_ID, query: live });
  const ids = (all.data ?? []).slice(-20).reverse();
  const props = useReadContracts({ allowFailure: false, contracts: ids.map((p) => ({ address: D.treasury, abi: treasuryAbi, functionName: "proposal", args: [p], chainId: CHAIN_ID }) as const), query: { ...live, enabled: ids.length > 0 } });
  const votes = useReadContracts({ allowFailure: false, contracts: ids.flatMap((p) => team.members.map((m) => ({ address: D.treasury, abi: treasuryAbi, functionName: "approved", args: [p, m], chainId: CHAIN_ID }) as const)), query: { ...live, enabled: ids.length > 0 } });
  const list = (pots.data ?? []) as unknown as Pot[], n = team.members.length;
  const secrets = useSecrets(ASSETS.flatMap((_, i) => { const p = list[i]; return [{ handle: p?.balance, contract: D.pay }, { handle: p?.limited ? p.limit : undefined, contract: D.pay }, { handle: p?.limited ? p.spent : undefined, contract: D.pay }]; }));
  const money = ASSETS.map((t, i) => {
    const p = list[i], [balance, limit, spent] = secrets.slice(i * 3, i * 3 + 3).map((s) => s.value), fresh = !!p && now >= Number(p.since) + PERIOD, used = fresh ? 0n : spent;
    return { t, p, balance, limit, used, resets: p ? Number(p.since) + PERIOD : 0, room: limit === undefined || used === undefined ? undefined : limit > used ? limit - used : 0n };
  });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-5">
        <Card title="Team money">
          {pots.isLoading ? <Skeleton /> : pots.isError ? <Note tone="warn">Couldn&apos;t load the team&apos;s money. It retries by itself.</Note> : <div className="divide-y divide-line">{money.map(({ t, p, balance, limit, used, resets }) => (
            <div key={t.key} className="grid gap-1 py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-3 font-bold"><TokenIcon symbol={t.symbol} size={36} />{t.symbol}</span><span className="text-lg font-bold"><Private value={balance} /></span></div>
              {p?.limited && <p className="flex flex-wrap gap-x-1.5 pl-12 text-sm text-muted">Budget used: <Private value={used} /> of <Private value={limit} />{resets > now && <span>(new period in {span(resets - now)})</span>}</p>}
            </div>
          ))}</div>}
        </Card>
        <Card title="Proposals">
          {all.isLoading || (ids.length > 0 && (props.isLoading || votes.isLoading)) ? <Skeleton /> : all.isError || props.isError || votes.isError ? <Note tone="warn">Couldn&apos;t load the proposals. It retries by itself.</Note> : !props.data?.length ? <Empty title="No proposals yet">Propose a payment, a budget or a new member. It happens when {team.needed} of {n} members agree.</Empty> : <ul className="divide-y divide-line">{props.data.map((p, k) => <Item key={String(ids[k])} id={ids[k]} n={nth(all.data, ids[k])} p={p as Proposal} team={team} me={a.address!} now={now} yes={team.members.filter((_, m) => votes.data?.[k * n + m])} />)}</ul>}
        </Card>
      </div>
      <div className="grid content-start gap-5">
        <Propose id={id} team={team} money={money} />
        <Fund id={id} a={a} />
        <Card title="Members"><ul className="divide-y divide-line">{team.members.map((m) => <li key={m} className="num flex items-center justify-between py-2.5 text-[15px]"><span className="font-semibold">{short(m)}</span>{same(m, a.address) && <Badge>You</Badge>}</li>)}</ul><p className="mt-3 text-[13px] text-muted">{team.needed} of {n} must approve.</p></Card>
      </div>
    </div>
  );
}

type Kind = "pay" | "budget" | "member";
type Money = { t: (typeof ASSETS)[number]; balance?: bigint; room?: bigint }[];
function Propose({ id, team, money }: { id: bigint; team: Team; money: Money }) {
  const f = useFlow(), [kind, setKind] = useState<Kind>("pay"), [key, setKey] = useState("USDC"), [who, setWho] = useState(""), [text, setText] = useState(""), [memo, setMemo] = useState(""), [chosen, setLeaving] = useState<string>(team.members[0]);
  const leaving = team.members.find((x) => x === chosen) ?? team.members[0]; // the team can change while this is open
  const m = money.find((x) => x.t.key === key)!, t = m.t, w = checkAddress(who), v = text ? parseAmount(text) : undefined;
  const member = kind === "member", inTeam = member && w && team.members.some((x) => same(x, w)), bad = member ? undefined : amountError(v), badWho = who && !w ? "That isn't a wallet address." : inTeam ? "Already a member." : undefined;
  const warn = kind === "pay" && v ? (m.balance !== undefined && v > m.balance ? "More than the team has now. It can only be paid once there is enough." : m.room !== undefined && v > m.room ? "More than what is left of the budget." : undefined) : undefined;
  const go = () => f.run(async (x) => {
    const at = { address: D.treasury, abi: treasuryAbi };
    if (member) await x.send("Propose member change", { ...at, functionName: "proposeMember", args: [id, leaving, w] });
    else {
      const e = await x.encrypt(D.treasury, [v!]);
      if (kind === "pay") await x.send("Propose team payment", { ...at, functionName: "proposePayment", args: [id, t.token, w, keccak256(toHex(memo)), e.handles[0], e.proof] });
      else await x.send("Propose team budget", { ...at, functionName: "proposeBudget", args: [id, t.token, e.handles[0], e.proof] });
    }
    setText(""); setWho(""); setMemo("");
    return `Proposed. Your approval is counted; ${team.needed - 1} more needed.`;
  });
  return (
    <Card title="Propose">
      <Tabs<Kind> label="What to propose" value={kind} onChange={setKind} items={[["pay", "Payment"], ["budget", "Budget"], ["member", "Member"]]} />
      <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        {member ? <SelectField label="Who leaves" value={leaving} onChange={setLeaving} options={team.members.map((x) => [x, short(x)])} /> : <SelectField label="Asset" token={t.symbol} value={key} onChange={setKey} options={ASSET_OPTIONS} />}
        {kind !== "budget" && <TextField label={member ? "Who joins instead" : "Who gets paid"} value={who} onChange={setWho} placeholder="0x…" error={badWho} />}
        {!member && <AmountField label={kind === "pay" ? "Amount" : "Most that may leave in 30 days"} unit={t.symbol} value={text} onChange={setText} error={bad} hint={warn ?? (kind === "pay" ? "Only members can read it." : "Members see it. A payment over the budget moves nothing.")} />}
        {kind === "pay" && <TextField label="Reference (optional)" value={memo} onChange={setMemo} hint="Only a fingerprint is stored on chain. Tell your team yourself what it is for." />}
        {member && <p className="text-[13px] text-muted">The new member can read the team&apos;s money. The old one can&apos;t read new amounts, but may have seen earlier ones.</p>}
        <Button type="submit" busy={f.busy} disabled={member ? !w || !!badWho : !v || !!bad || (kind === "pay" && (!w || !!badWho))}>Propose</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}

function Fund({ id, a }: { id: bigint; a: Account }) {
  const f = useFlow(), [key, setKey] = useState("USDC"), [text, setText] = useState("");
  const i = ASSETS.findIndex((x) => x.key === key), t = ASSETS[i], v = text ? parseAmount(text) : undefined, bad = amountError(v, a.balances[i]);
  return (
    <Card title="Add money">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => {
        await x.allow(t.token, D.treasury, "Cipher Treasury");
        const enc = await x.encrypt(D.treasury, [v!]);
        const rc = await x.send(`Add ${t.symbol} to team`, { address: D.treasury, abi: treasuryAbi, functionName: "fund", args: [id, t.token, enc.handles[0], enc.proof] });
        setText(""); return x.settle(rc, t.token, "Nothing moved: your encrypted balance was too low.");
      }); }}>
        <SelectField label="Asset" token={t.symbol} value={key} onChange={setKey} options={ASSET_OPTIONS} />
        <AmountField label="Amount" unit={t.symbol} value={text} onChange={setText} max={a.balances[i]} error={bad} hint="You can't take it back alone." />
        <Button type="submit" kind="secondary" busy={f.busy} disabled={!v || !!bad}>Add money</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}

function Item({ id, n, p, team, me, now, yes }: { id: bigint; n: number | undefined; p: Proposal; team: Team; me: Address; now: number; yes: readonly Address[] }) {
  const f = useFlow(), pay = p.kind === 0, member = p.kind === 2, unit = assetByToken(p.token)?.symbol ?? "", late = now > Number(p.createdAt) + PERIOD;
  const [amount, paid] = useSecrets([{ handle: member ? undefined : p.amount, contract: D.pay }, { handle: pay && p.state === 2 ? p.paid : undefined, contract: D.pay }]);
  const open = p.state === 1 && !late, mine = yes.some((x) => same(x, me)), stuck = pay && p.state === 2 && paid.value !== undefined && amount.value !== undefined && paid.value < amount.value;
  const badge = p.state === 3 ? <Badge>Cancelled</Badge> : p.state === 1 ? (late ? <Badge>Expired</Badge> : <Badge tone="gold">{yes.length} of {team.needed} approved</Badge>)
    : !pay ? <Badge tone="ok">Done</Badge> : paid.value === undefined ? <Badge>Approved, result encrypted</Badge> : stuck ? <Badge tone="gold">Approved, not paid</Badge> : <Badge tone="ok">Paid</Badge>;
  const last = yes.length + 1 >= team.needed;
  const act = (label: string, functionName: "approve" | "retry" | "cancel", note: string) => f.run(async (x) => { await x.send(label, { address: D.treasury, abi: treasuryAbi, functionName, args: [id] }); return note; });
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0">
        <p className="font-bold">{member ? <>Replace {short(p.leaving)} with {short(p.to)}</> : pay ? <span className="inline-flex flex-wrap items-center gap-x-1.5">Pay <Private value={amount.value} unit={unit} /> to {short(p.to)}</span> : <span className="inline-flex flex-wrap items-center gap-x-1.5">Budget of <Private value={amount.value} unit={unit} /> per 30 days</span>}</p>
        <p className="num text-sm text-muted">{tag(n)}by {same(p.by, me) ? "you" : short(p.by)}, {when(p.createdAt)}</p></div>{badge}</div>
      {yes.length > 0 && <p className="num text-[13px] text-muted">Approved by {yes.map((x) => (same(x, me) ? "you" : short(x))).join(", ")}</p>}
      {(open || stuck) && <div className="flex flex-wrap gap-2 empty:hidden">
        {open && !mine && <Button busy={f.busy} onClick={() => act("Approve proposal", "approve", !last ? "Approved." : pay ? "Approved, and the payment ran. If the team's money or budget is too small, it moved nothing and shows as not paid." : "Approved and done.")}>{last ? (pay ? "Approve and pay" : "Approve and finish") : "Approve"}</Button>}
        {open && same(p.by, me) && <Button kind="secondary" busy={f.busy} onClick={() => act("Cancel proposal", "cancel", "Cancelled.")}>Cancel</Button>}
        {stuck && !late && <Button kind="secondary" busy={f.busy} onClick={() => act("Run payment again", "retry", "Ran again. It pays only if the team's money and budget are enough.")}>Try the payment again</Button>}
      </div>}
      {stuck && <p className="text-[13px] text-muted">{late ? "It wasn't paid in time. Propose it again." : `The team's money or budget is too small for ${fmt(amount.value!, 6, 6)} ${unit}, so nothing moved.`}</p>}
      <Status state={f.state} />
    </li>
  );
}
