"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Address, Hex } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { loansAbi } from "@/generated/abis";
import { Gate, NewModule, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { AmountField, Badge, Button, Card, Empty, Note, Private, Row, SelectField, Skeleton, Status, Tabs, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D, assetByToken, extras } from "@/lib/contracts";
import { useAccount, usePolicies } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { ASSET_OPTIONS, addressError, amountError } from "@/lib/form";
import { checkAddress, due, fmt, parseAmount, short, span, when } from "@/lib/format";
import { loanNumbers, tag } from "@/lib/numbers";
import { proofFor } from "@/lib/proof";

const TERMS: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["180", "180 days"], ["365", "1 year"]];
type View = "borrow" | "lend";
type Loan = { lender: Address; borrower: Address; token: Address; policyId: number; term: number; createdAt: number; dueAt: number; state: number; principal: Hex; owed: Hex; paid: Hex };

export default function Loans() {
  return <Page app="loans"><NewModule><Gate app="loans"><Suspense><Body /></Suspense></Gate></NewModule></Page>;
}
function Body() {
  const q = useSearchParams(), a = useAccount(), now = useNow();
  const [view, setView] = useState<View>(q.get("to") ? "lend" : "borrow");
  const query = { enabled: extras && !!a.address, refetchInterval: 15_000 };
  const ids = useReadContract({ address: D.loans, abi: loansAbi, functionName: "loansOf", args: [a.address!], chainId: CHAIN_ID, query });
  const recent = (ids.data ?? []).slice(-30).reverse();
  const list = useReadContracts({ allowFailure: false, contracts: recent.map((id) => ({ address: D.loans, abi: loansAbi, functionName: "loan", args: [id], chainId: CHAIN_ID }) as const), query: { ...query, enabled: recent.length > 0 } });
  const me = a.address!.toLowerCase();
  // Older loans are read once, only to count them. Who lent never changes.
  const older = (ids.data ?? []).slice(0, -30);
  const before = useReadContracts({ allowFailure: false, contracts: older.map((id) => ({ address: D.loans, abi: loansAbi, functionName: "loan", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: older.length > 0, staleTime: Infinity } });
  const numbers = older.length && !before.data ? [] : loanNumbers([...(before.data ?? []), ...[...(list.data ?? [])].reverse()].map((l) => (l as Loan).lender), me).reverse();
  const rows = (list.data ?? []).map((l, i) => ({ id: recent[i], n: numbers[i] as number | undefined, l: l as Loan })).filter(({ l }) => (view === "lend" ? l.lender : l.borrower).toLowerCase() === me);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-5">
        <Tabs<View> label="Your side" value={view} onChange={setView} items={[["borrow", "I'm borrowing"], ["lend", "I'm lending"]]} />
        <Card title={view === "borrow" ? "Offers and loans to you" : "Loans you gave"}>
          {ids.isLoading || (recent.length > 0 && list.isLoading) ? <Skeleton /> : ids.isError || list.isError ? <Note tone="warn">Couldn&apos;t load your loans. It retries by itself.</Note> : !rows.length ? <Empty title={view === "borrow" ? "Nobody has offered you a loan yet" : "You haven't lent anything yet"}>{view === "borrow" ? "Send your wallet address to someone who wants to lend to you. Their offer appears here." : "Fill in the offer form. Your money waits in the contract until they answer, and you can take it back before that."}</Empty> : <ul className="divide-y divide-line">{rows.map((r) => <Item key={String(r.id)} id={r.id} n={r.n} l={r.l} lends={view === "lend"} now={now} have={a.balances[ASSETS.findIndex((x) => x.token.toLowerCase() === r.l.token.toLowerCase())]} />)}</ul>}
        </Card>
      </div>
      <div className="grid content-start gap-5">
        <Offer to={q.get("to") ?? ""} a={a} />
        <Note tone="warn">There is no collateral. If the borrower doesn&apos;t pay back, the contract can&apos;t make them. Lend only to people you know.</Note>
      </div>
    </div>
  );
}

function Offer({ to, a }: { to: string; a: ReturnType<typeof useAccount> }) {
  const f = useFlow(), policies = usePolicies();
  const [who, setWho] = useState(to), [key, setKey] = useState("USDC"), [give, setGive] = useState(""), [back, setBack] = useState(""), [policy, setPolicy] = useState("0"), [days, setDays] = useState("30");
  const i = ASSETS.findIndex((x) => x.key === key), t = ASSETS[i], w = checkAddress(who);
  const v = give ? parseAmount(give) : undefined, b = back ? parseAmount(back) : undefined;
  const bad = amountError(v, a.balances[i]), less = b && v && b < v;
  const options = (policies.data ?? []).map((p, k) => [String(k), p.name, p.active] as const).filter((p) => p[2]).map(([k, n]) => [k, n] as [string, string]);
  const go = () => f.run(async (x) => {
    await x.allow(t.token, D.loans, "Cipher Loans");
    const e = await x.encrypt(D.loans, [v!, b!]);
    const rc = await x.send("Offer loan", { address: D.loans, abi: loansAbi, functionName: "offer", args: [w, t.token, Number(policy), Number(days) * 86400, e.handles[0], e.handles[1], e.proof] });
    setGive(""); setBack("");
    return x.settle(rc, t.token, "The offer exists but holds nothing: your encrypted balance was too low. Cancel it and try a smaller amount.");
  });
  return (
    <Card title="Offer a loan">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <TextField label="Who you lend to" value={who} onChange={setWho} placeholder="0x…" error={addressError(who, a.address)} />
        <SelectField label="Asset" token={t.symbol} value={key} onChange={setKey} options={ASSET_OPTIONS} />
        <AmountField label="They receive" unit={t.symbol} value={give} onChange={setGive} max={a.balances[i]} error={bad} />
        <AmountField label="They pay back" unit={t.symbol} value={back} onChange={setBack} error={amountError(b)} hint={v && b ? (less ? "Less than you lend." : b === v ? "No interest." : `You earn ${fmt(b - v, 6, 6)} ${t.symbol}, or ${(Number(((b - v) * 10000n) / v) / 100).toFixed(2)}%.`) : "In total, including any interest."} />
        <SelectField label="Time to pay back" value={days} onChange={setDays} options={TERMS} />
        <SelectField label="Their Passport must say yes to" value={policy} onChange={setPolicy} options={options} />
        <Button type="submit" busy={f.busy} disabled={!w || !!addressError(who, a.address) || !v || !b || !!bad || !options.length}>Offer loan</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}

function Item({ id, n, l, lends, now, have }: { id: bigint; n: number | undefined; l: Loan; lends: boolean; now: number; have?: bigint }) {
  const f = useFlow(), question = usePolicies().data?.[l.policyId]?.name ?? `Question ${l.policyId}`;
  const [text, setText] = useState("");
  const unit = assetByToken(l.token)?.symbol ?? "", open = l.state === 1, answered = l.state === 2;
  const s = useSecrets([{ handle: l.principal, contract: D.pay }, { handle: l.state === 3 ? undefined : l.owed, contract: D.pay }, { handle: answered ? l.paid : undefined, contract: D.pay }]);
  const [principal, owed, paid] = s.map((x) => x.value);
  const left = owed !== undefined && paid !== undefined ? owed - paid : undefined, none = answered && principal === 0n, late = answered && now > l.dueAt;
  const v = text ? parseAmount(text) : undefined;
  const badge = open ? <Badge tone="gold">{lends ? "Waiting for them" : "Waiting for you"}</Badge> : l.state === 3 ? <Badge>Ended</Badge>
    : none ? <Badge>Not lent</Badge> : left === 0n ? <Badge tone="ok">Paid back</Badge> : left === undefined ? <Badge>Answered, result encrypted</Badge> : late ? <Badge tone="bad">Late</Badge> : <Badge tone="gold">Due in {span(l.dueAt - now)}</Badge>;
  const accept = () => f.run(async (x) => {
    const proof = await proofFor(x, D.loans, l.policyId);
    const rc = await x.send("Accept loan", { address: D.loans, abi: loansAbi, functionName: "accept", args: [id, proof] });
    return x.settle(rc, l.token, "Your Passport answer was no, so the money went back to the lender. You owe nothing.", "in");
  });
  const close = () => f.run(async (x) => { await x.send(lends ? "Cancel loan offer" : "Decline loan", { address: D.loans, abi: loansAbi, functionName: "close", args: [id] }); return lends ? "Cancelled. The money is back in your balance." : "Declined. The money went back to the lender."; });
  const repay = () => f.run(async (x) => {
    await x.allow(l.token, D.loans, "Cipher Loans");
    const e = await x.encrypt(D.loans, [v!]);
    const rc = await x.send("Pay back loan", { address: D.loans, abi: loansAbi, functionName: "repay", args: [id, e.handles[0], e.proof] });
    setText(""); return x.settle(rc, l.token, "Nothing moved: it was already paid back, or your encrypted balance was too low.");
  });
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><p className="font-bold"><Private value={principal} unit={unit} /></p><p className="num text-sm text-muted">{tag(n)}{lends ? `to ${short(l.borrower)}` : `from ${short(l.lender)}`}, {when(l.createdAt)}</p></div>{badge}
      </div>
      {l.state !== 3 && !none && <div className="divide-y divide-line">
        <Row label="To pay back"><Private value={owed} unit={unit} /></Row>
        {answered && <Row label="Paid back so far"><Private value={paid} unit={unit} /></Row>}
        {answered && <Row label="Due">{due(l.dueAt)}</Row>}
        {open && <Row label="Time to pay back">{TERMS.find(([d]) => Number(d) * 86400 === l.term)?.[1] ?? span(l.term)}</Row>}
        <Row label="Question">{question}</Row>
      </div>}
      {none && <p className="text-sm text-muted">The Passport answer was no, so nothing was lent and nothing is owed. Only you two can see this.</p>}
      {open && <div className="flex flex-wrap gap-2">
        {!lends && <Button busy={f.busy} disabled={principal === 0n} onClick={accept}>Accept with my Passport</Button>}
        <Button kind="secondary" disabled={f.busy} onClick={close}>{lends ? "Cancel offer" : "Decline"}</Button>
      </div>}
      {open && principal === 0n && <Note tone="warn">This offer holds no money{lends ? ". Cancel it and make a new one." : ", so there is nothing to accept."}</Note>}
      {open && !lends && principal !== 0n && <p className="text-[13px] text-muted">Your Passport answers the question with yes or no. The lender learns only that, because the money either arrives or comes back.</p>}
      {answered && !lends && !none && left !== 0n && <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); void repay(); }}>
        <AmountField label="Pay back" unit={unit} value={text} onChange={setText} max={left !== undefined && have !== undefined ? (left < have ? left : have) : left} error={amountError(v, have)} hint={left === undefined ? "Reveal your values to see what is left." : `${fmt(left, 6, 6)} ${unit} left. You never pay more than that.`} />
        <Button type="submit" className="sm:mb-[25px]" busy={f.busy} disabled={!v || !!amountError(v, have)}>Pay back</Button>
      </form>}
      <Status state={f.state} />
    </li>
  );
}
