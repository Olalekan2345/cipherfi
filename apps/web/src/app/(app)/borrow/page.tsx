"use client";
import { useState } from "react";
import { lendAbi, marginAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { AmountField, Button, Card, Note, Private, Row, Status, Tabs, TextField, cx } from "@/components/ui";
import { MAX64 } from "@/lib/config";
import { D } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { bps, checkAddress, fmt, parseAmount } from "@/lib/format";

type Mode = "deposit" | "borrow" | "repay" | "withdraw";
const LABEL: Record<Mode, string> = { deposit: "Add collateral", borrow: "Borrow", repay: "Repay", withdraw: "Remove collateral" };

export default function Borrow() {
  return <Page title="Borrow" intro="Borrow cUSDC against ctBNB. The contract checks your limit without seeing your numbers."><Gate what="borrow"><Body /></Gate></Page>;
}
function Body() {
  const a = useAccount();
  const [mode, setMode] = useState<Mode>("deposit");
  const [text, setText] = useState("");
  const f = useFlow();
  const p = a.market.bnbPrice;
  // Collateral that current debt does not need, rounded down.
  const free = a.collateral === undefined || a.debt === undefined || !p ? undefined : (() => { const need = (a.debt * 10n ** 12n) / (p * 7000n) + 1n; return a.debt === 0n ? a.collateral : a.collateral > need ? a.collateral - need : 0n; })();
  const max = { deposit: a.balances[1], borrow: a.capacity, withdraw: free, repay: a.debt === undefined || a.balances[0] === undefined ? undefined : a.debt < a.balances[0] ? a.debt : a.balances[0] }[mode];
  const unit = mode === "deposit" || mode === "withdraw" ? "ctBNB" : "cUSDC";
  const v = text ? parseAmount(text) : undefined;
  const error = v === null ? "Enter a positive amount with up to 6 decimals." : v && max !== undefined && v > max ? { deposit: "More than you have.", borrow: "Over your limit.", withdraw: "Your debt needs that collateral.", repay: "More than you owe or have." }[mode] : undefined;
  const go = () => f.run(async (x) => {
    const coll = unit === "ctBNB", to = coll ? D.margin : D.lend, token = coll ? D.cBNB : D.cUSDC;
    if (mode === "deposit" || mode === "repay") await x.allow(token, to, coll ? "Cipher Margin" : "Cipher Lend");
    const all = (mode === "repay" && v === a.debt) || (mode === "withdraw" && v === a.collateral);
    const e = await x.encrypt(to, [all ? MAX64 : v!]);
    const rc = await x.send(LABEL[mode], { address: to, abi: coll ? marginAbi : lendAbi, functionName: mode, args: [e.handles[0], e.proof] });
    setText("");
    const why = { deposit: "Nothing moved: your ctBNB balance was too low.", borrow: "Nothing was borrowed: it was over your limit, or the pool lacks the cash.", repay: "Nothing moved: your cUSDC balance was too low, or you owe nothing.", withdraw: "Nothing moved: your debt needs that collateral." }[mode];
    return x.settle(rc, token, why, mode === "deposit" || mode === "repay" ? "out" : "in");
  });
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <Tabs label="Action" value={mode} onChange={(m) => { setMode(m); setText(""); }} items={(["deposit", "borrow", "repay", "withdraw"] as Mode[]).map((m) => [m, LABEL[m]])} />
        <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <AmountField label="Amount" unit={unit} value={text} onChange={setText} max={max} error={error} hint={max === undefined ? "Reveal your values to see your limit." : `${fmt(max, 6, 4)} available`} />
          <Button type="submit" busy={f.busy} disabled={!v || !!error || (a.market.priceStale && mode !== "deposit" && mode !== "repay")}>{LABEL[mode]}</Button>
          <Status state={f.state} />
        </form>
      </Card>
      <div className="grid content-start gap-5">
        <Card title="Your loan">
          <div className="divide-y divide-line">
            <Row label="Collateral"><Private value={a.collateral} unit="ctBNB" loading={a.decrypting} /></Row>
            <Row label="Collateral value"><Private value={a.collateralUsd} as="usd" loading={a.decrypting} /></Row>
            <Row label="Debt, with interest"><Private value={a.debt} unit="cUSDC" loading={a.decrypting} /></Row>
            <Row label="Interest rate">{a.market.borrowBps === undefined ? "–" : bps(a.market.borrowBps)}</Row>
          </div>
          {a.usedPct !== undefined && <Meter pct={a.usedPct} />}
          {a.usedPct !== undefined && a.debt! > 0n && a.collateral! > 0n && <p className="mt-3 text-sm text-muted">Can be liquidated if BNB falls below <span className="num font-medium text-text">${fmt((a.debt! * 10n ** 12n) / (a.collateral! * 8000n), 8)}</span>. Only you can see this price.</p>}
        </Card>
        <Note>Borrow up to 70% of collateral value. Liquidation starts at 80% with a 5% bonus. Going over a limit doesn&apos;t fail publicly: the transaction confirms and moves an encrypted zero.</Note>
        <Liquidate />
      </div>
    </div>
  );
}
function Meter({ pct }: { pct: number }) {
  const w = Math.min(100, pct), tone = pct > 100 ? "bg-bad" : pct > 80 ? "bg-gold" : "bg-ok";
  return <div className="mt-4"><div className="mb-1.5 flex justify-between text-sm"><span className="text-muted">Limit used</span><span className="num font-medium">{pct.toFixed(1)}%{pct > 100 ? ", over limit" : pct > 80 ? ", close to limit" : ""}</span></div><div role="meter" aria-label="Borrowing limit used" aria-valuenow={w} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded bg-raised"><div className={cx("h-full", tone)} style={{ width: `${w}%` }} /></div></div>;
}
function Liquidate() {
  const [who, setWho] = useState(""), [text, setText] = useState("");
  const f = useFlow();
  const w = checkAddress(who), v = text ? parseAmount(text) : undefined;
  return (
    <details className="rounded-card border border-line bg-surface p-5">
      <summary className="font-semibold">Liquidate a loan</summary>
      <p className="my-3 text-sm text-muted">Repay part of an unsafe loan and receive its collateral plus 5%. If the loan is safe, nothing moves and you pay only gas.</p>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => {
        await x.allow(D.cUSDC, D.lend, "Cipher Lend");
        const enc = await x.encrypt(D.lend, [v!]);
        const rc = await x.send("Try liquidation", { address: D.lend, abi: lendAbi, functionName: "liquidate", args: [w, enc.handles[0], enc.proof] });
        return x.settle(rc, D.cBNB, "Nothing moved: that loan is safe, or your cUSDC balance was too low.", "in");
      }); }}>
        <TextField label="Borrower address" value={who} onChange={setWho} placeholder="0x…" error={who && !w ? "That isn't a wallet address." : undefined} />
        <AmountField label="Repay up to" unit="cUSDC" value={text} onChange={setText} error={v === null ? "Enter a positive amount." : undefined} />
        <Button type="submit" kind="secondary" busy={f.busy} disabled={!w || !v}>Try liquidation</Button>
        <Status state={f.state} />
      </form>
    </details>
  );
}
