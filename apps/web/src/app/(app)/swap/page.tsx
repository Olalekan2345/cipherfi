"use client";
import { useState } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import { passportAbi, swapAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { AmountField, Button, Card, Empty, Note, Private, Row, SelectField, Status } from "@/components/ui";
import { Token } from "@/components/Token";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D, PRIME_POLICY, assetByToken } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { fmt, parseAmount, span, when } from "@/lib/format";

export default function Swap() {
  return <Page app="swap"><Gate app="swap"><Body /></Gate></Page>;
}
function Body() {
  const a = useAccount();
  const now = useNow();
  const [from, setFrom] = useState("USDC");
  const [to, setTo] = useState("BNB");
  const [text, setText] = useState("");
  const [slip, setSlip] = useState("50");
  const f = useFlow();
  const p = useFlow();
  const i = ASSETS.findIndex((x) => x.key === from), o = ASSETS.findIndex((x) => x.key === to);
  const price = (k: string) => (k === "BNB" ? a.market.bnbPrice : 100_000_000n);
  const att = usePrime(a.address, now);
  const v = text ? parseAmount(text) : undefined, have = a.balances[i];
  const pi = price(from), po = price(to);
  const gross = v && pi && po ? (v * pi) / po : undefined;
  const quote = gross === undefined ? undefined : (gross * 9970n) / 10000n;
  const min = quote === undefined ? undefined : (quote * (10000n - BigInt(slip))) / 10000n;
  const error = v === null ? "Enter a positive amount with up to 6 decimals." : v && have !== undefined && v > have ? "More than you have." : undefined;
  const pick = (set: (s: string) => void, other: string, swapOther: (s: string) => void, cur: string) => (s: string) => { if (s === other) swapOther(cur); set(s); };
  const go = () => f.run(async (x) => {
    const tin = ASSETS[i], tout = ASSETS[o];
    await x.allow(tin.token, D.swap, "Cipher Swap");
    const e = await x.encrypt(D.swap, [v!, min!]);
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const rc = await x.send("Swap", { address: D.swap, abi: swapAbi, functionName: "swap", args: [tin.token, tout.token, e.handles[0], e.handles[1], e.proof, deadline, att?.id ?? 0n] });
    setText("");
    return x.settle(rc, tout.token, "Nothing moved. The price passed your limit, your balance was too low, or the desk lacked inventory.", "in");
  });
  const opts = ASSETS.map((x) => [x.key, x.symbol] as [string, string]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <div className="grid gap-4 sm:grid-cols-2"><SelectField label="From" token={ASSETS[i].symbol} value={from} options={opts} onChange={pick(setFrom, to, setTo, from)} /><SelectField label="To" token={ASSETS[o].symbol} value={to} options={opts} onChange={pick(setTo, from, setFrom, to)} /></div>
          <AmountField label="Amount" unit={ASSETS[i].symbol} value={text} onChange={setText} max={have} error={error} />
          <SelectField label="Price limit" value={slip} onChange={setSlip} options={[["10", "0.1% below quote"], ["50", "0.5% below quote"], ["100", "1% below quote"]]} />
          <div className="divide-y divide-line rounded-lg border border-line px-3">
            <Row label="You get about"><span className="num">{quote === undefined ? "–" : <>{fmt(quote, 6, 6)} <Token symbol={ASSETS[o].symbol} /></>}</span></Row>
            <Row label="At least, or nothing moves"><span className="num">{min === undefined ? "–" : <>{fmt(min, 6, 6)} <Token symbol={ASSETS[o].symbol} /></>}</span></Row>
            <Row label="Fee">{att ? "0.30%, or free if you are Prime" : "0.30%"}</Row>
          </div>
          <Button type="submit" busy={f.busy} disabled={!v || !!error || !min || a.market.priceStale}>Swap</Button>
          <Status state={f.state} />
        </form>
      </Card>
      <div className="grid content-start gap-5">
        <Card title="Trade free with your Passport">
          <p className="text-sm text-muted">Issue the Prime check to the swap contract. It waives the fee if you hold $1,000 net collateral and owe less than half of it. The contract applies the answer while it is still encrypted, so nobody learns whether you qualified.</p>
          <div className="mt-4 grid gap-3">{att ? <p className="text-sm"><span className="font-bold text-ok">Attached to your swaps.</span> <span className="text-muted">Expires in {span(att.expiresAt - now)}.</span></p> : <Button kind="secondary" className="justify-self-start" busy={p.busy} onClick={() => p.run(async (x) => { await x.send("Issue Prime check to the swap", { address: D.passport, abi: passportAbi, functionName: "issue", args: [D.swap, BigInt(PRIME_POLICY), 7 * 86400] }); return "Issued. Your next swaps will use it for 7 days."; })}>Issue the Prime check</Button>}<Status state={p.state} /></div>
        </Card>
        <Card title="Your receipts"><Receipts /></Card>
        <Note>This is a prefunded test desk, not an exchange. It fills completely at the oracle price or not at all. The pair, your address and the time are public.</Note>
      </div>
    </div>
  );
}

function usePrime(address: string | undefined, now: number) {
  const ids = useReadContract({ address: D.passport, abi: passportAbi, functionName: "bySubject", args: [address as `0x${string}`], chainId: CHAIN_ID, query: { enabled: !!address } });
  const recent = (ids.data ?? []).slice(-20);
  const at = useReadContracts({ allowFailure: false, contracts: recent.map((id) => ({ address: D.passport, abi: passportAbi, functionName: "attestation", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: recent.length > 0 } });
  const k = at.data?.findLastIndex((x) => x.verifier.toLowerCase() === D.swap.toLowerCase() && x.policyId === PRIME_POLICY && x.status === 2 && x.expiresAt > now + 60) ?? -1;
  return k < 0 ? undefined : { id: recent[k], expiresAt: at.data![k].expiresAt };
}
function Receipts() {
  const { address } = useAccount();
  const ids = useReadContract({ address: D.swap, abi: swapAbi, functionName: "receiptsOf", args: [address!], chainId: CHAIN_ID, query: { enabled: !!address } });
  const recent = (ids.data ?? []).slice(-5).reverse();
  const rs = useReadContracts({ allowFailure: false, contracts: recent.map((id) => ({ address: D.swap, abi: swapAbi, functionName: "receipt", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: recent.length > 0 } });
  const s = useSecrets((rs.data ?? []).flatMap((r) => [{ handle: r.paid, contract: D.swap }, { handle: r.received, contract: D.swap }]));
  if (!rs.data?.length) return <Empty title="No swaps yet">Each swap leaves an encrypted receipt that only you can read.</Empty>;
  return <ul className="divide-y divide-line">{rs.data.map((r, i) => <li key={String(recent[i])} className="py-3 text-sm first:pt-0"><div className="flex flex-wrap items-center justify-between gap-2"><span><Private value={s[i * 2]?.value} unit={assetByToken(r.tokenIn)?.symbol} /> <span className="text-muted">for</span> <Private value={s[i * 2 + 1]?.value} unit={assetByToken(r.tokenOut)?.symbol} /></span><span className="num text-muted">{when(r.at)}</span></div></li>)}</ul>;
}
