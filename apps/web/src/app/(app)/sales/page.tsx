"use client";
import { useState } from "react";
import type { Address, Hex } from "viem";
import { useQuery } from "@tanstack/react-query";
import { useReadContract, useReadContracts } from "wagmi";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { saleAbi } from "@/generated/abis";
import { Gate, NewModule, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { Token, TokenIcon } from "@/components/Token";
import { AmountField, Badge, Button, Card, Empty, Note, Private, Row, SelectField, Skeleton, Status, Tabs } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D, assetByToken, extras } from "@/lib/contracts";
import { useAccount, usePolicies } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { ASSET_OPTIONS, amountError } from "@/lib/form";
import { fmt, parseAmount, short, span, when } from "@/lib/format";
import { nth, tag } from "@/lib/numbers";
import { proofFor } from "@/lib/proof";

const LENGTHS: [string, string][] = [["600", "10 minutes"], ["3600", "1 hour"], ["86400", "1 day"], ["259200", "3 days"], ["604800", "7 days"], ["2592000", "30 days"]];
type View = "open" | "mine";
type Account = ReturnType<typeof useAccount>;
type Sale = { seller: Address; lotToken: Address; payToken: Address; createdAt: number; endsAt: number; bidders: number; cancelled: boolean; collected: boolean; gate: number; lot: Hex; reserve: Hex; proceeds: Hex };
type Bid = { number: number; claimed: boolean; amount: Hex; won: Hex };

export default function Sales() {
  return <Page app="sales"><NewModule><Gate app="sales"><Body /></Gate></NewModule></Page>;
}
function Body() {
  const a = useAccount(), now = useNow(), [view, setView] = useState<View>("open");
  const live = { enabled: extras && !!a.address, refetchInterval: 15_000 };
  const count = useReadContract({ address: D.sale, abi: saleAbi, functionName: "count", chainId: CHAIN_ID, query: live });
  const own = useReadContract({ address: D.sale, abi: saleAbi, functionName: "salesOf", args: [a.address!], chainId: CHAIN_ID, query: live });
  const total = Number(count.data ?? 0n), newest = Array.from({ length: Math.min(total, 30) }, (_, i) => BigInt(total - i));
  const ids = view === "open" ? newest : (own.data ?? []).slice(-30).reverse(), source = view === "open" ? count : own;
  const sales = useReadContracts({ allowFailure: false, contracts: ids.map((id) => ({ address: D.sale, abi: saleAbi, functionName: "sale", args: [id], chainId: CHAIN_ID }) as const), query: { ...live, enabled: ids.length > 0 } });
  const bids = useReadContracts({ allowFailure: false, contracts: ids.map((id) => ({ address: D.sale, abi: saleAbi, functionName: "bidOf", args: [id, a.address!], chainId: CHAIN_ID }) as const), query: { ...live, enabled: ids.length > 0 && !!a.address } });
  const rows = sales.data && bids.data ? ids.map((id, i) => ({ id, n: view === "mine" ? nth(own.data, id) : undefined, s: sales.data[i] as Sale, b: bids.data[i] as Bid })).filter(({ s }) => view === "mine" || (!s.cancelled && s.endsAt > now)) : [];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-5">
        <Tabs<View> label="Which sales" value={view} onChange={setView} items={[["open", "Open now"], ["mine", "My sales and bids"]]} />
        <Card title={view === "open" ? "Open for bids" : "Yours"}>
          {source.isLoading || (ids.length > 0 && (sales.isLoading || bids.isLoading)) ? <Skeleton /> : source.isError || sales.isError || bids.isError ? <Note tone="warn">Couldn&apos;t load the sales. It retries by itself.</Note> : !rows.length ? <Empty title={view === "open" ? "Nothing is for sale right now" : "You have no sales or bids yet"}>{view === "open" ? "Be the first: put something up with the form." : "Sales you start and sales you bid in appear here, also after they end."}</Empty> : <ul className="divide-y divide-line">{rows.map((r) => <Item key={String(r.id)} {...r} a={a} now={now} />)}</ul>}
        </Card>
      </div>
      <div className="grid content-start gap-5">
        <Sell a={a} onDone={() => setView("mine")} />
        <Note>Everyone can see what is for sale, who bid and how many bids there are. No one can see how much anyone bid. At the end the seller learns only the winning price, and each bidder only their own result.</Note>
      </div>
    </div>
  );
}

function Sell({ a, onDone }: { a: Account; onDone: () => void }) {
  const f = useFlow(), policies = usePolicies();
  const [lotKey, setLotKey] = useState("BNB"), [payKey, setPayKey] = useState("USDC"), [lot, setLot] = useState(""), [least, setLeast] = useState(""), [length, setLength] = useState("86400"), [gate, setGate] = useState("0");
  const i = ASSETS.findIndex((x) => x.key === lotKey), t = ASSETS[i], pays = ASSETS.filter((x) => x.key !== lotKey), pay = pays.find((x) => x.key === payKey) ?? pays[0];
  const v = lot ? parseAmount(lot) : undefined, m = least ? parseAmount(least) : 0n, bad = amountError(v, a.balances[i]);
  const gates: [string, string][] = [["0", "Anyone can bid"], ...(policies.data ?? []).map((p, k) => [String(k + 1), p.name, p.active] as const).filter((p) => p[2]).map(([k, n]) => [k, `Passport: ${n}`] as [string, string])];
  const go = () => f.run(async (x) => {
    await x.allow(t.token, D.sale, "Cipher Sale");
    const e = await x.encrypt(D.sale, [v!, m!]);
    const rc = await x.send("Start sale", { address: D.sale, abi: saleAbi, functionName: "open", args: [t.token, pay.token, Number(length), Number(gate), e.handles[0], e.handles[1], e.proof] });
    setLot(""); setLeast(""); onDone();
    return x.settle(rc, t.token, "The sale started with nothing in it: your encrypted balance was too low. Cancel it and try a smaller amount.");
  });
  return (
    <Card title="Sell something">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <SelectField label="You sell" token={t.symbol} value={lotKey} onChange={setLotKey} options={ASSET_OPTIONS} />
        <AmountField label="How much" unit={t.symbol} value={lot} onChange={setLot} max={a.balances[i]} error={bad} hint="Bidders need to know this, so it becomes public." />
        <SelectField label="Bids are in" token={pay.symbol} value={pay.key} onChange={setPayKey} options={pays.map((x) => [x.key, x.symbol])} />
        <AmountField label="Lowest price you accept (optional)" unit={pay.symbol} value={least} onChange={setLeast} error={amountError(m)} hint="For everything together. Stays secret." />
        <SelectField label="Open for" value={length} onChange={setLength} options={LENGTHS} />
        <SelectField label="Who can bid" value={gate} onChange={setGate} options={gates} />
        <Button type="submit" busy={f.busy} disabled={!v || !!bad || m === null}>Start sale</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}

/** The size of a lot. Its contract makes it public, so no wallet signature is needed. */
function useLot(handle: Hex) {
  const sdk = useZamaSDK();
  return useQuery({ queryKey: ["lot", handle], staleTime: Infinity, gcTime: Infinity, retry: 5, retryDelay: 5_000, refetchInterval: (q) => (q.state.data === undefined ? 30_000 : false), queryFn: async () => String((await sdk.decryption.decryptPublicValues([handle])).clearValues[handle]) });
}
function Item({ id, n, s, b, a, now }: { id: bigint; n: number | undefined; s: Sale; b: Bid; a: Account; now: number }) {
  const f = useFlow(), policies = usePolicies(), lot = useLot(s.lot);
  const [text, setText] = useState("");
  const mine = s.seller.toLowerCase() === a.address!.toLowerCase(), bidden = b.number > 0, over = now >= s.endsAt;
  const sold = assetByToken(s.lotToken)?.symbol ?? "", unit = assetByToken(s.payToken)?.symbol ?? "", have = a.balances[ASSETS.findIndex((x) => x.token.toLowerCase() === s.payToken.toLowerCase())];
  const [myBid, won, least, got] = useSecrets([{ handle: bidden ? b.amount : undefined, contract: D.pay }, { handle: b.claimed ? b.won : undefined, contract: D.pay }, { handle: mine ? s.reserve : undefined, contract: D.pay }, { handle: mine && s.collected ? s.proceeds : undefined, contract: D.pay }]);
  const v = text ? parseAmount(text) : undefined, empty = lot.data === "0";
  const badge = s.cancelled ? <Badge>Cancelled</Badge> : !over ? <Badge tone="gold">Ends in {span(s.endsAt - now)}</Badge>
    : mine && s.collected ? (got.value === undefined ? <Badge>Ended, result encrypted</Badge> : got.value ? <Badge tone="ok">Sold</Badge> : <Badge>Not sold</Badge>)
    : bidden && b.claimed ? (won.value === undefined ? <Badge>Ended, result encrypted</Badge> : won.value ? <Badge tone="ok">You won</Badge> : <Badge>You didn&apos;t win</Badge>) : <Badge>Ended</Badge>;
  const bid = () => f.run(async (x) => {
    const proof = s.gate ? await proofFor(x, D.sale, s.gate - 1) : 0n;
    await x.allow(s.payToken, D.sale, "Cipher Sale");
    const e = await x.encrypt(D.sale, [v!]);
    const rc = await x.send(bidden ? "Raise bid" : "Place bid", { address: D.sale, abi: saleAbi, functionName: "bid", args: [id, proof, e.handles[0], e.proof] });
    setText(""); return x.settle(rc, s.payToken, s.gate ? "Your bid holds nothing: your Passport answer was no, or your encrypted balance was too low. Nobody else can tell." : "Your bid holds nothing: your encrypted balance was too low.");
  });
  const claim = () => f.run(async (x) => { const rc = await x.send("Get sale result", { address: D.sale, abi: saleAbi, functionName: "claim", args: [id] }); return x.settle(rc, s.lotToken, "You didn't win. Your whole bid is back in your balance.", "in"); });
  const collect = () => f.run(async (x) => { const rc = await x.send("Collect from sale", { address: D.sale, abi: saleAbi, functionName: "collect", args: [id] }); return x.settle(rc, s.payToken, "Nobody reached your lowest price, so what you were selling is back in your balance.", "in"); });
  const cancel = () => f.run(async (x) => { await x.send("Cancel sale", { address: D.sale, abi: saleAbi, functionName: "cancel", args: [id] }); return "Cancelled. What you were selling is back in your balance."; });
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3"><TokenIcon symbol={sold} size={40} /><div className="min-w-0"><p className="num font-bold">{lot.data === undefined ? <span className={lot.isError ? "text-muted" : "working text-muted"}>{lot.isError ? "Amount not available" : "Loading amount"}</span> : fmt(BigInt(lot.data), 6, 6)} <Token symbol={sold} /></p><p className="num text-sm text-muted">{tag(n)}{mine ? "sold by you" : `from ${short(s.seller)}`}, {when(s.createdAt)}</p></div></div>{badge}
      </div>
      <div className="divide-y divide-line">
        <Row label="Bids">{s.bidders === 0 ? "None yet" : <span className="num">{s.bidders}, amounts hidden</span>}</Row>
        <Row label="Paid in"><Token symbol={unit} /></Row>
        {s.gate > 0 && <Row label="Passport must say yes to">{policies.data?.[s.gate - 1]?.name ?? `Question ${s.gate - 1}`}</Row>}
        {mine && <Row label="Your lowest price">{least.value === 0n ? "None" : <Private value={least.value} unit={unit} />}</Row>}
        {mine && s.collected && <Row label="You received"><Private value={got.value} unit={unit} /></Row>}
        {bidden && <Row label="Your bid"><Private value={myBid.value} unit={unit} /></Row>}
        {bidden && b.claimed && <Row label="You received"><Private value={won.value === undefined ? undefined : won.value || myBid.value} unit={won.value === 0n ? unit : sold} /></Row>}
      </div>
      {empty && !s.cancelled && <Note tone="warn">There is nothing in this sale{mine ? ". Cancel it and start a new one." : ", so don't bid on it."}</Note>}
      {!mine && !over && !s.cancelled && lot.isError && <Note tone="warn">Zama can&apos;t say yet how much is in this sale. Wait until the amount shows before you bid.</Note>}
      {!mine && !over && !s.cancelled && !empty && <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); void bid(); }}>
        <AmountField label={bidden ? "Add to your bid" : "Your bid for all of it"} unit={unit} value={text} onChange={setText} max={have} error={amountError(v, have)} hint={bidden ? "It is added to what you already bid." : "Held until the end. If you don't win, all of it comes back."} />
        <Button type="submit" className="sm:mb-[25px]" busy={f.busy} disabled={!v || !!amountError(v, have)}>{bidden ? "Raise bid" : "Place bid"}</Button>
      </form>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {bidden && over && !b.claimed && <Button busy={f.busy} onClick={claim}>Get my result</Button>}
        {mine && over && !s.collected && !s.cancelled && s.bidders > 0 && <Button busy={f.busy} onClick={collect}>Collect</Button>}
        {mine && !s.cancelled && !s.collected && s.bidders === 0 && <Button kind="secondary" busy={f.busy} onClick={cancel}>{over ? "Take it back" : "Cancel sale"}</Button>}
      </div>
      {bidden && over && !b.claimed && <p className="text-[13px] text-muted">Winner or not, everyone presses the same button, so nobody watching can tell who won.</p>}
      <Status state={f.state} />
    </li>
  );
}
