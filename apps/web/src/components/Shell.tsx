"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Activity, ArrowLeftRight, BookOpen, Droplets, Eye, EyeOff, House, IdCard, Landmark, Menu, PiggyBank, Repeat, Send, Settings, Shield, Wallet as WalletIcon, X } from "lucide-react";
import type { Address } from "viem";
import { useBalance, useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { CHAIN_ID } from "@/lib/config";
import { deployed } from "@/lib/contracts";
import { explain } from "@/lib/errors";
import { APPS, type AppKey } from "@/lib/apps";
import { fmt, short } from "@/lib/format";
import { Decode } from "./Decode";
import { usePrivacy } from "./Privacy";
import { Token } from "./Token";
import { Button, Note, cx } from "./ui";

const NAV = [
  ["Workspace", [["/overview", "Overview", House], ["/shield", "Encrypt / Decrypt", Shield], ["/payments", "Payments", Send], ["/swap", "Swap", ArrowLeftRight]]],
  ["Confidential finance", [["/passport", "Capital Passport", IdCard], ["/lend", "Lend", Landmark], ["/borrow", "Borrow", WalletIcon], ["/vaults", "Vaults", PiggyBank], ["/strategies", "Strategies", Repeat]]],
  ["Manage", [["/activity", "Activity", Activity], ["/faucet", "Test tokens", Droplets], ["/docs", "How it works", BookOpen], ["/settings", "Settings", Settings]]],
] as const;

function Nav({ onPick }: { onPick?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="grid gap-6">
      {NAV.map(([group, items]) => (
        <div key={group}>
          <p className="mb-1.5 px-4 text-[13px] font-semibold text-muted">{group}</p>
          <ul>{items.map(([href, label, Icon]) => {
            const on = path === href;
            return <li key={href}><Link href={href} onClick={onPick} aria-current={on ? "page" : undefined} className={cx("flex min-h-11 items-center gap-3 rounded-full px-4 text-[15px] transition-colors", on ? "bg-yellow font-bold text-ink" : "font-semibold text-muted hover:bg-raised hover:text-text")}><Icon size={17} aria-hidden />{label}</Link></li>;
          })}</ul>
        </div>
      ))}
    </nav>
  );
}

const never = () => () => {};
/** False on the server and during hydration, so wallet state never causes a mismatch. */
export const useMounted = () => useSyncExternalStore(never, () => true, () => false);

/** Testnet BNB pays for gas, so it is always in view. Gold when there is none. */
function Gas({ of, className }: { of: Address; className?: string }) {
  const { data } = useBalance({ address: of, chainId: CHAIN_ID, query: { refetchInterval: 15_000 } });
  return <span className={cx("num whitespace-nowrap", data?.value === 0n ? "text-gold" : "text-muted", className)}><Token symbol="tBNB" size={15}>{data ? fmt(data.value, 18, 4) : "…"} tBNB</Token></span>;
}

export function Wallet() {
  const mounted = useMounted();
  const { address, addresses, chainId, status } = useConnection();
  const connectors = useConnectors();
  const { mutate: connect, isPending, error } = useConnect();
  const { mutate: disconnect } = useDisconnect();
  const { mutate: switchChain, isPending: switching } = useSwitchChain();
  if (!mounted) return <Button disabled>Connect wallet</Button>;
  if (status === "connected" && address) {
    if (chainId !== CHAIN_ID) return <Button busy={switching} onClick={() => switchChain({ chainId: CHAIN_ID })}>Switch to BNB testnet</Button>;
    const others = addresses?.filter((a) => a !== address) ?? [];
    return (
      <details className="relative">
        <summary className="num flex min-h-11 list-none items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-bold"><span className="size-2 shrink-0 rounded-full bg-ok" aria-hidden /><span className="grid leading-tight sm:flex sm:items-center sm:gap-2"><span className="whitespace-nowrap">{short(address)}</span><Gas of={address} className="text-xs sm:border-l sm:border-line sm:pl-2 sm:text-sm" /></span><span className="sr-only">, wallet menu</span></summary>
        <div className="absolute right-0 z-30 mt-2 grid w-64 gap-1 rounded-lg border border-line bg-surface p-2 text-sm shadow-[0_24px_60px_-20px_rgb(20_21_28/0.35)]">
          <p className="num break-all px-2 py-1 text-xs text-muted">{address}</p>
          <button type="button" className="min-h-10 rounded-md px-2 text-left font-semibold hover:bg-raised" onClick={() => void navigator.clipboard.writeText(address)}>Copy address</button>
          <button type="button" className="min-h-10 rounded-md px-2 text-left font-semibold hover:bg-raised" onClick={() => disconnect()}>Disconnect</button>
          {others.length > 0 && <div className="mt-1 border-t border-line px-2 py-2"><p className="text-xs text-muted">Your other connected accounts. Switch in your wallet.</p><ul>{others.map((a) => <li key={a} className="num flex items-center justify-between gap-2 pt-2"><span>{short(a)}</span><Gas of={a} /></li>)}</ul></div>}
        </div>
      </details>
    );
  }
  const found = connectors.filter((c) => c.id !== "injected");
  const list = found.length ? found : connectors;
  if (list.length > 1) return (
    <details className="relative">
      <summary className="flex min-h-11 list-none items-center rounded-full bg-primary px-5 text-[15px] font-bold text-on-primary">Connect wallet</summary>
      <div className="absolute right-0 z-30 mt-2 grid w-56 gap-1 rounded-lg border border-line bg-surface p-2 text-sm shadow-[0_24px_60px_-20px_rgb(20_21_28/0.35)]">{list.map((c) => <button key={c.uid} type="button" className="min-h-10 rounded-md px-2 text-left font-semibold hover:bg-raised" onClick={() => connect({ connector: c, chainId: CHAIN_ID })}>{c.name}</button>)}</div>
    </details>
  );
  return <div className="grid justify-items-end gap-1"><Button busy={isPending} onClick={() => connect({ connector: list[0], chainId: CHAIN_ID })}>Connect wallet</Button>{error && <p role="alert" className="max-w-64 text-right text-xs text-bad">{/provider not found/i.test(error.message) ? "No browser wallet found. Install MetaMask, then reload." : explain(error)}</p>}</div>;
}

export function RevealToggle() {
  const { visible, busy, reveal, hide, error } = usePrivacy();
  const { address } = useConnection();
  if (!useMounted() || !address) return null;
  return <div className="grid justify-items-end gap-1"><Button kind="secondary" busy={busy} onClick={() => (visible ? hide() : void reveal())}>{!busy && (visible ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />)}<span>{visible ? "Hide" : "Reveal"}<span className="hidden md:inline"> my values</span></span></Button>{error && <p role="alert" className="max-w-56 text-right text-xs text-bad">{error}</p>}</div>;
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-full bg-primary px-5 py-3 text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh lg:block">
        <div className="dark flex h-full flex-col gap-7 overflow-y-auto rounded-r-card bg-bg px-4 py-7">
          <Link href="/" className="px-3"><Image src="/brand/cipherfi-lockup-dark.svg" alt="CipherFi home" width={148} height={40} priority className="h-9 w-auto" /></Link>
          <Nav />
        </div>
      </aside>
      <div className="mx-auto w-full min-w-0 max-w-[1480px] xl:px-4">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 bg-bg/85 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <button type="button" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)} className="grid size-11 place-items-center rounded-full border border-line bg-surface">{open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}<span className="sr-only">Menu</span></button>
            <Link href="/"><Image src="/brand/cipherfi-icon-light.svg" alt="CipherFi home" width={32} height={32} /></Link>
          </div>
          <span className="hidden items-center gap-2 text-sm font-semibold text-gold sm:flex"><span className="size-2 rounded-full bg-gold" aria-hidden /><span className="whitespace-nowrap">BNB testnet<span className="hidden xl:inline">. Tokens have no value.</span></span></span>
          <div className="flex items-start gap-2"><RevealToggle /><Wallet /></div>
        </header>
        {open && <div id="mobile-nav" className="dark mx-3 rounded-card bg-bg p-4 lg:hidden"><Nav onPick={() => setOpen(false)} /></div>}
        <main id="main" className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-16 pt-6 sm:px-6">
          {!deployed && <Note tone="warn">CipherFi&apos;s contracts are not deployed to BNB testnet yet, so actions are switched off. Nothing on these pages is sample data.</Note>}
          {children}
        </main>
      </div>
    </div>
  );
}

/** Every page opens the same way: a thin and bold title, one plain sentence, and two strips of its own artwork. */
export function Page({ app, children }: { app: AppKey; children: ReactNode }) {
  const { name, what, art, art2 } = APPS[app];
  const cut = name.lastIndexOf(" ") + 1, lead = name.slice(0, cut).trim(), last = name.slice(cut);
  return (
    <>
      <div className="grid items-end gap-x-10 gap-y-6 pb-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div>
          <h1 aria-label={name} className="text-[44px] leading-[1.02] sm:text-6xl">{lead && <span className="thin"><Decode text={lead} />{" "}</span>}<span className="font-extrabold"><Decode text={last} from={cut} /></span></h1>
          <p className="mt-3 max-w-2xl text-lg leading-snug text-muted">{what}</p>
        </div>
        <div className="grid gap-2.5 overflow-hidden" aria-hidden>
          <span className="enter relative ml-[18%] h-11 overflow-hidden rounded-full sm:h-14" style={{ "--x": "160px", "--y": "0" } as CSSProperties}><Image src={art} alt="" fill sizes="420px" className="object-cover" /></span>
          <span className="enter relative mr-[34%] h-11 overflow-hidden rounded-full sm:h-14" style={{ "--x": "-160px", "--y": "0", "--d": "120ms" } as CSSProperties}><Image src={art2} alt="" fill sizes="340px" className="object-cover" /></span>
        </div>
      </div>
      {children}
    </>
  );
}

/** Shows children only with a connected wallet on a live deployment. Until then it says what the page is for. */
export function Gate({ children, app }: { children: ReactNode; app: AppKey }) {
  const { address } = useConnection();
  const mounted = useMounted();
  const { art, steps } = APPS[app];
  if (!mounted || !address) return (
    <section className="grid overflow-hidden rounded-card bg-surface md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="relative min-h-52 md:min-h-[420px]"><Image src={art} alt="" fill sizes="(min-width: 768px) 520px, 100vw" className="object-cover" placeholder="blur" /></div>
      <div className="grid content-center gap-6 p-6 sm:p-10">
        <h2 className="text-3xl leading-tight sm:text-4xl"><span className="thin">How it works </span><span className="font-extrabold">in three steps</span></h2>
        <ol className="grid gap-4">{steps.map((s, i) => <li key={s} className="flex items-start gap-4 text-lg leading-snug"><span className="num grid size-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white" aria-hidden>{i + 1}</span><span className="pt-1">{s}</span></li>)}</ol>
        <div className="justify-self-start [&>div]:justify-items-start"><Wallet /></div>
        <p className="text-sm text-muted">Your numbers are decrypted only in this browser tab, after you sign a free message.</p>
      </div>
    </section>
  );
  if (!deployed) return null;
  return children;
}
