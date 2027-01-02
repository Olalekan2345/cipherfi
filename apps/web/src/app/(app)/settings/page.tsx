"use client";
import { useReadContracts } from "wagmi";
import { tokenAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { AutoHideCard } from "@/components/AutoHideCard";
import { usePrivacy } from "@/components/Privacy";
import { Button, Card, Note, Row, Skeleton, Status } from "@/components/ui";
import { Token } from "@/components/Token";
import { CHAIN_ID, RPC_URLS, addrUrl } from "@/lib/config";
import { ASSETS, D, NAMES, extras, hasDuel, hasLaunch, hasPayroll } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { short } from "@/lib/format";

const SPENDERS = [D.margin, D.lend, D.vault, D.swap, D.pay, D.pilot, ...(extras ? [D.loans, D.treasury, D.sale] : []), ...(hasPayroll ? [D.payroll] : []), ...(hasLaunch ? [D.launch] : []), ...(hasDuel ? [D.duel] : [])];
export default function Settings() {
  return <Page app="settings"><Gate app="settings"><Body /></Gate></Page>;
}
function Body() {
  const { address } = useAccount();
  const { visible, hide } = usePrivacy();
  const f = useFlow();
  const pairs = ASSETS.flatMap((t) => SPENDERS.map((s) => ({ t, s })));
  const q = useReadContracts({ allowFailure: false, contracts: pairs.map((p) => ({ address: p.t.token, abi: tokenAbi, functionName: "isOperator", args: [address!, p.s], chainId: CHAIN_ID }) as const), query: { enabled: !!address } });
  const on = pairs.filter((_, i) => q.data?.[i]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Token permissions">
        <p className="mb-3 text-sm text-muted">These contracts can move the token named, in any amount, until the permission ends: 30 days, or a year for a payroll your team can collect from. Their code only does so when you call them, when a strategy you approved runs, or when your team collects its pay.</p>
        {q.isLoading ? <Skeleton /> : !on.length ? <p className="text-sm">No active permissions.</p> : <ul className="divide-y divide-line">{on.map(({ t, s }) => <li key={t.key + s} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{NAMES[s.toLowerCase()]} can use <Token symbol={t.symbol} /></span><Button kind="quiet" disabled={f.busy} onClick={() => f.run(async (x) => { await x.send(`Remove ${NAMES[s.toLowerCase()]} from ${t.symbol}`, { address: t.token, abi: tokenAbi, functionName: "setOperator", args: [s, 0] }); return "Permission removed."; })}>Remove</Button></li>)}</ul>}
        <div className="mt-3"><Status state={f.state} /></div>
      </Card>
      <Card title="Read permit">
        <p className="text-sm text-muted">Each reveal asks your wallet to sign a free message that lets this tab decrypt your own values. The permit and the numbers stay in the tab&apos;s memory. Hiding, switching wallet or reloading removes both, and the next reveal asks your wallet again.</p>
        <div className="mt-4">{visible ? <Button kind="secondary" onClick={hide}>Hide my values</Button> : <p className="text-sm">No permit is active. Your values are hidden.</p>}</div>
      </Card>
      <AutoHideCard />
      <Card title="Contracts"><div className="divide-y divide-line">{Object.entries(NAMES).map(([a, n]) => <Row key={a} label={n}><a className="num underline underline-offset-2" href={addrUrl(a)} target="_blank" rel="noreferrer">{short(a)}</a></Row>)}</div></Card>
      <div className="grid content-start gap-5"><Card title="Network"><div className="divide-y divide-line"><Row label="Chain">BNB testnet (97)</Row><Row label="Node">{new URL(RPC_URLS[0]).hostname}</Row></div></Card><Note>The RPC node you use can see your IP address and which accounts you look up. The Activity page also asks OnFinality&apos;s public node for older events. Encryption doesn&apos;t hide that.</Note></div>
    </div>
  );
}
