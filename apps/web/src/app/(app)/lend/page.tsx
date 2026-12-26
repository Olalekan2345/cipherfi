"use client";
import { useState } from "react";
import { lendAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { AmountField, Badge, Button, Card, Note, Private, Row, Status, Tabs } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { MAX64 } from "@/lib/config";
import { D } from "@/lib/contracts";
import { useAccount, useMarket } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { bps, parseAmount, span } from "@/lib/format";

const BANDS = ["under 20%", "20 to 40%", "40 to 60%", "60 to 80%", "80 to 90%", "over 90%"];
export default function Lend() {
  return <Page title="Lend" intro="Supply cUSDC and earn what borrowers pay. Nobody can see how much you supplied."><Market /><Gate what="supply cUSDC"><Body /></Gate></Page>;
}

function Market() {
  const m = useMarket();
  const now = useNow();
  const f = useFlow();
  const waiting = !!m.pendingBand && BigInt(m.pendingBand) !== 0n;
  const ready = now >= m.pokedAt + 600;
  const update = () => f.run(async (x) => {
    if (!waiting) await x.send("Measure pool usage", { address: D.lend, abi: lendAbi, functionName: "requestBand" });
    const h = await x.read<`0x${string}`>({ address: D.lend, abi: lendAbi, functionName: "pendingBand" });
    const r = await x.openPublic(h);
    await x.send("Set the proven rate", { address: D.lend, abi: lendAbi, functionName: "settleBand", args: [Number(r.value), r.proof] });
    return `Pool usage is ${BANDS[Number(r.value)]}. Rates updated.`;
  });
  return (
    <Card title="cUSDC market" aside={m.fresh === undefined ? null : m.fresh ? <Badge tone="ok">Rate proven {span(now - m.bandAt)} ago</Badge> : <Badge tone="gold">Rate needs a fresh proof</Badge>}>
      <dl className="grid gap-4 sm:grid-cols-3">
        {[["Suppliers earn", m.supplyBps === undefined ? "–" : bps(m.supplyBps)], ["Borrowers pay", m.borrowBps === undefined ? "–" : bps(m.borrowBps)], ["Pool usage", m.band === undefined ? "–" : BANDS[m.band]]].map(([l, v]) => <div key={l}><dt className="text-sm text-muted">{l}</dt><dd className="num mt-1 text-2xl font-semibold">{v}</dd></div>)}
      </dl>
      <p className="mt-4 max-w-prose text-sm text-muted">Totals are encrypted. The contract compares them under encryption and publishes only the usage range, signed by Zama&apos;s key network. Rates follow from it. Supplier interest pauses if the proof is over a day old.</p>
      <div className="mt-4 grid justify-items-start gap-3"><Button kind="secondary" busy={f.busy} disabled={m.band === undefined || (!waiting && !ready)} onClick={() => void update()}>{waiting ? "Finish the rate update" : ready ? "Update the rate" : `Next update in ${span(m.pokedAt + 600 - now)}`}</Button><Status state={f.state} /></div>
    </Card>
  );
}

function Body() {
  const a = useAccount();
  const [mode, setMode] = useState<"supply" | "withdraw">("supply");
  const [text, setText] = useState("");
  const f = useFlow();
  const have = mode === "supply" ? a.balances[0] : a.supplied;
  const v = text ? parseAmount(text) : undefined;
  const error = v === null ? "Enter a positive amount with up to 6 decimals." : v && have !== undefined && v > have ? "More than you have." : undefined;
  const go = () => f.run(async (x) => {
    if (mode === "supply") await x.allow(D.cUSDC, D.lend, "Cipher Lend");
    // Withdrawing everything asks for the maximum, so interest earned since the page loaded is included.
    const e = await x.encrypt(D.lend, [mode === "withdraw" && v === have ? MAX64 : v!]);
    const rc = await x.send(mode === "supply" ? "Supply cUSDC" : "Withdraw cUSDC", { address: D.lend, abi: lendAbi, functionName: mode, args: [e.handles[0], e.proof] });
    setText("");
    return x.settle(rc, D.cUSDC, mode === "supply" ? "Nothing moved: your cUSDC balance was too low." : "Nothing moved: the pool's cash is lent out right now. Your position is unchanged.", mode === "supply" ? "out" : "in");
  });
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <Tabs label="Action" value={mode} onChange={(m) => { setMode(m); setText(""); }} items={[["supply", "Supply"], ["withdraw", "Withdraw"]]} />
        <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <AmountField label="Amount" unit="cUSDC" value={text} onChange={setText} max={have} error={error} hint={have === undefined ? "Reveal your values to see your balance." : undefined} />
          <Button type="submit" busy={f.busy} disabled={!v || !!error}>{mode === "supply" ? "Supply" : "Withdraw"}</Button>
          <Status state={f.state} />
        </form>
      </Card>
      <div className="grid content-start gap-5">
        <Card title="Your position"><div className="divide-y divide-line"><Row label="Supplied, with interest"><Private value={a.supplied} unit="cUSDC" loading={a.decrypting} /></Row><Row label="Available to supply"><Private value={a.balances[0]} unit="cUSDC" loading={a.decrypting} /></Row></div></Card>
        <Note>You can withdraw as long as the pool holds enough cash. Test market, not audited.</Note>
      </div>
    </div>
  );
}
