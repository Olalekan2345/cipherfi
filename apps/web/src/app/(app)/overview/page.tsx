"use client";
import Link from "next/link";
import { Gate, Page } from "@/components/Shell";
import { Card, Empty, Note, Private, Skeleton, cx } from "@/components/ui";
import { PassportPanel } from "@/components/PassportPanel";
import { History } from "@/components/History";
import { usePrivacy } from "@/components/Privacy";
import { useAccount } from "@/lib/data";
import { fmt, usd } from "@/lib/format";

export default function Overview() {
  return <Page title="Overview" intro="Your whole position, encrypted on chain and decrypted only here."><Gate what="see your position"><Body /></Gate></Page>;
}

function Body() {
  const a = useAccount();
  const { visible } = usePrivacy();
  if (a.loading) return <Skeleton rows={5} />;
  if (a.failed) return <Note tone="warn">Couldn&apos;t read BNB testnet. It retries by itself every few seconds.</Note>;
  const parts = [a.walletUsd, a.collateralUsd, a.supplied, a.savings];
  const ready = parts.every((x) => x !== undefined) && a.debt !== undefined;
  const gross = ready ? parts.reduce<bigint>((s, x) => s + x!, 0n) : undefined;
  const net = gross === undefined ? undefined : gross - a.debt!;
  const plain = a.handles?.every((h) => BigInt(h) === 0n), fresh = plain && a.publicBalances?.every((b) => b === 0n);
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 content-start gap-5">
        {a.gas === 0n || fresh ? <Card><Empty title="Start with test tokens" action={<Link href="/faucet" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary">Get test tokens</Link>}>You need a little testnet BNB for gas, then CipherFi&apos;s faucet gives you tokens to encrypt.</Empty></Card> : plain ? <Card><Empty title="Encrypt your test tokens" action={<Link href="/shield" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary">Encrypt tokens</Link>}>Your tokens are still public. Convert them into cUSDC, ctUSDT or ctBNB to pay, lend and borrow privately.</Empty></Card> : null}
        <Card>
          <p className="text-sm text-muted">Net position</p>
          <p className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl"><Private value={net} as="usd" loading={a.decrypting} /></p>
          {a.market.priceStale && <p className="mt-2 text-sm text-gold">The BNB price feed is out of date, so dollar values are paused.</p>}
          {visible && a.decryptFailed && <p className="mt-2 text-sm text-gold">Some values aren&apos;t ready. Zama may still be computing your last transaction. Hide and reveal to retry.</p>}
          <Allocation parts={ready ? (parts as bigint[]) : undefined} gross={gross} />
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-3">
            {([["Encrypted balance", a.walletUsd], ["Collateral", a.collateralUsd], ["Supplied", a.supplied], ["Savings", a.savings], ["Debt", a.debt], ["Can still borrow", a.capacity]] as const).map(([l, v]) => (
              <div key={l} className="bg-surface p-4"><dt className="text-xs text-muted">{l}</dt><dd className="mt-1 text-lg font-semibold"><Private value={v} as="usd" loading={a.decrypting} /></dd></div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">BNB at {a.market.bnbPrice ? `$${fmt(a.market.bnbPrice, 8)}` : "no price"} from Chainlink. Test stablecoins are counted as $1.</p>
        </Card>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[["/shield", "Encrypt"], ["/payments", "Pay"], ["/swap", "Swap"], ["/lend", "Lend"], ["/borrow", "Borrow"], ["/vaults", "Save"]].map(([h, l]) => <Link key={h} href={h} className="flex min-h-12 items-center justify-center rounded-lg border border-line bg-surface text-sm font-medium hover:border-primary">{l}</Link>)}
        </div>
        <Card title="Recent activity" aside={<Link href="/activity" className="text-sm text-primary hover:underline">View all</Link>}><History limit={5} /></Card>
      </div>
      <PassportPanel />
    </div>
  );
}

const TONES = ["bg-primary", "bg-gold", "bg-muted", "bg-text"];
function Allocation({ parts, gross }: { parts?: bigint[]; gross?: bigint }) {
  if (!parts || !gross) return null;
  const names = ["Encrypted balance", "Collateral", "Supplied", "Savings"];
  const pct = parts.map((p) => Number((p * 1000n) / gross) / 10);
  return (
    <div className="mt-5">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded" aria-hidden>{pct.map((p, i) => p > 0 && <div key={i} className={TONES[i]} style={{ width: `${p}%` }} title={`${names[i]} ${usd(parts[i])}`} />)}</div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">{pct.map((p, i) => <li key={i} className="num flex items-center gap-1.5"><span className={cx("size-2.5 rounded-sm", TONES[i])} aria-hidden />{names[i]} {p}%</li>)}</ul>
    </div>
  );
}
