"use client";
import Image from "next/image";
import Link from "next/link";
import { Gate, Page } from "@/components/Shell";
import { Card, Empty, Note, Private, Skeleton, cx } from "@/components/ui";
import { PassportPanel } from "@/components/PassportPanel";
import { History } from "@/components/History";
import { usePrivacy } from "@/components/Privacy";
import { useAccount } from "@/lib/data";
import { APPS, type AppKey } from "@/lib/apps";
import { fmt, usd } from "@/lib/format";

export default function Overview() {
  return <Page app="overview"><Gate app="overview"><Body /></Gate></Page>;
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
        {a.gas === 0n || fresh ? <Card><Empty title="Start with test tokens" action={<Link href="/faucet" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-[15px] font-bold text-on-primary">Get test tokens</Link>}>You need a little testnet BNB for gas, then CipherFi&apos;s faucet gives you tokens to encrypt.</Empty></Card> : plain ? <Card><Empty title="Encrypt your test tokens" action={<Link href="/shield" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-[15px] font-bold text-on-primary">Encrypt tokens</Link>}>Your tokens are still public. Convert them into cUSDC, ctUSDT or ctBNB to pay, lend and borrow privately.</Empty></Card> : null}
        <Card className="dark border-0! bg-bg! sm:p-8!">
          <p className="text-lg font-semibold text-muted">Net position</p>
          <p className="mt-2 text-5xl font-extrabold tracking-[-0.02em] sm:text-7xl"><Private value={net} as="usd" loading={a.decrypting} /></p>
          {a.market.priceStale && <p className="mt-2 text-sm text-gold">The BNB price feed is out of date, so dollar values are paused.</p>}
          {visible && a.decryptFailed && <p className="mt-2 text-sm text-gold">Some values aren&apos;t ready. Zama may still be computing your last transaction. Hide and reveal to retry.</p>}
          <Allocation parts={ready ? (parts as bigint[]) : undefined} gross={gross} />
          <dl className="mt-7 grid grid-cols-2 gap-2 lg:grid-cols-3">
            {([["Encrypted balance", a.walletUsd], ["Collateral", a.collateralUsd], ["Supplied", a.supplied], ["Savings", a.savings], ["Debt", a.debt], ["Can still borrow", a.capacity]] as const).map(([l, v]) => (
              <div key={l} className="rounded-lg bg-surface p-4"><dt className="text-sm text-muted">{l}</dt><dd className="mt-1 text-xl font-bold"><Private value={v} as="usd" loading={a.decrypting} /></dd></div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-muted">BNB at {a.market.bnbPrice ? `$${fmt(a.market.bnbPrice, 8)}` : "no price"} from Chainlink. Test stablecoins are counted as $1.</p>
        </Card>
        <nav aria-label="New" className="grid gap-2.5 md:grid-cols-2 2xl:grid-cols-3">
          {NEW.map(([k, title, line]) => <Link key={k} href={APPS[k].href} className="group relative isolate flex h-36 items-center md:last:col-span-2 2xl:last:col-span-1 overflow-hidden rounded-[22px] p-5 text-white"><Image src={APPS[k].art} alt="" fill sizes="(min-width: 768px) 560px, 100vw" className="-z-10 object-cover object-[50%_46%] transition-transform duration-700 group-hover:scale-105" /><span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-ink/85 via-ink/60 to-ink/5" /><span><span className="block text-2xl font-extrabold tracking-tight">{title}</span><span className="mt-1 block max-w-[30ch] text-[15px] leading-snug text-white/90">{line}</span></span></Link>)}
        </nav>
        <nav aria-label="Do something" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {DO.map(([k, l]) => <Link key={k} href={APPS[k].href} className="group relative isolate flex h-28 items-end overflow-hidden rounded-[22px] p-4 text-xl font-extrabold tracking-tight text-white"><Image src={APPS[k].art} alt="" fill sizes="240px" className="-z-10 object-cover transition-transform duration-700 group-hover:scale-108" /><span aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(130%_62%_at_10%_96%,rgb(16_17_20/0.62),rgb(16_17_20/0.55)_50%,transparent)]" />{l}</Link>)}
        </nav>
        <Card title="Recent activity" aside={<Link href="/activity" className="inline-flex min-h-10 items-center text-[15px] font-bold underline underline-offset-4">View all</Link>}><History limit={5} /></Card>
      </div>
      <PassportPanel />
    </div>
  );
}

const NEW: [AppKey, string, string][] = [["launch", "Launchpad", "Launch your own confidential token, or trade one. Nobody sees your amounts."], ["payroll", "Payroll", "Pay your whole team at once. Each person sees only their own pay."], ["duel", "Rock, paper, scissors", "Play a friend or the house. Nobody else learns the moves, or who won."]];
const DO: [AppKey, string][] = [["shield", "Encrypt"], ["payments", "Pay"], ["swap", "Swap"], ["lend", "Lend"], ["borrow", "Borrow"], ["vaults", "Save"], ["passport", "Prove"], ["loans", "Loans"], ["sales", "Sealed sales"], ["team", "Team"], ["strategies", "Schedule"], ["access", "Share a view"]];
const TONES = ["bg-yellow", "bg-[#ff7a59]", "bg-[#6f8bff]", "bg-text"];
function Allocation({ parts, gross }: { parts?: bigint[]; gross?: bigint }) {
  if (!parts || !gross) return null;
  const names = ["Encrypted balance", "Collateral", "Supplied", "Savings"];
  const pct = parts.map((p) => Number((p * 1000n) / gross) / 10);
  return (
    <div className="mt-5">
      <div className="flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden>{pct.map((p, i) => p > 0 && <div key={i} className={TONES[i]} style={{ width: `${p}%` }} title={`${names[i]} ${usd(parts[i])}`} />)}</div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{pct.map((p, i) => <li key={i} className="num flex items-center gap-1.5"><span className={cx("size-2.5 rounded-sm", TONES[i])} aria-hidden />{names[i]} {p}%</li>)}</ul>
    </div>
  );
}
