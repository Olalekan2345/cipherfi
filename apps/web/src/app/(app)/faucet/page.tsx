"use client";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { faucetAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { Button, Card, Note, Row, Status, cx } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { GAS_FAUCET } from "@/lib/config";
import { ASSETS, D } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { fmt, span } from "@/lib/format";

export default function Faucet() {
  return <Page title="Test tokens" intro="Everything here is on BNB testnet and has no monetary value."><Gate what="claim test tokens"><Body /></Gate></Page>;
}
function Body() {
  const a = useAccount();
  const f = useFlow();
  const now = useNow();
  const left = (a.nextClaimAt ?? 0) - now;
  const has = a.publicBalances?.some((b) => b > 0n);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="1. Testnet BNB for gas">
        <Row label="You have"><span className="num">{a.gas === undefined ? "…" : `${fmt(a.gas, 18, 4)} tBNB`}</span></Row>
        <p className="mb-4 mt-2 text-sm text-muted">CipherFi can&apos;t issue gas. BNB Chain&apos;s own faucet does, and may ask you to sign in.</p>
        <a href={GAS_FAUCET} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-4 text-sm font-medium hover:border-muted">Open the official faucet<ExternalLink size={14} aria-hidden /></a>
      </Card>
      <Card title="2. Tokens to use in CipherFi">
        <div className="divide-y divide-line">{ASSETS.map((x, i) => <Row key={x.key} label={`${x.key === "BNB" ? "5" : "5,000"} ${x.publicSymbol}`}><span className="num">You have {a.publicBalances ? fmt(a.publicBalances[i], x.publicDecimals, 4) : "…"}</span></Row>)}</div>
        <div className="mt-4 grid gap-3">
          <Button className="justify-self-start" busy={f.busy} disabled={left > 0 || a.gas === 0n} onClick={() => f.run(async (x) => { await x.send("Claim test tokens", { address: D.faucet, abi: faucetAbi, functionName: "claim" }); return "Claimed. These are ordinary public tokens until you encrypt them in step 3."; })}>{left > 0 ? `Next claim in ${span(left)}` : "Claim test tokens"}</Button>
          <Status state={f.state} />
        </div>
      </Card>
      <Card title="3. Turn them into confidential tokens" className="lg:col-span-2">
        <p className="max-w-2xl text-sm text-muted">Encrypt USDCMock into cUSDC, tUSDT into ctUSDT and tBNBx into ctBNB. Everything in CipherFi uses the encrypted versions, and you can decrypt them back at any time.</p>
        <Link href="/shield" className={cx("mt-4 inline-flex min-h-11 items-center rounded-lg px-4 text-sm", has ? "bg-primary font-semibold text-on-primary hover:bg-primary/85" : "border border-line bg-raised font-medium hover:border-muted")}>Encrypt or decrypt tokens</Link>
      </Card>
      <div className="lg:col-span-2"><Note>tBNBx and tUSDT are CipherFi test tokens. USDCMock is Zama&apos;s official test token on BNB testnet. One claim per wallet per day.</Note></div>
    </div>
  );
}
