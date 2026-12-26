"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Activity, ArrowLeftRight, BookOpen, Droplets, Eye, EyeOff, House, IdCard, Landmark, Menu, PiggyBank, Repeat, Send, Settings, Shield, Wallet as WalletIcon, X } from "lucide-react";
import type { Address } from "viem";
import { useBalance, useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { CHAIN_ID } from "@/lib/config";
import { deployed } from "@/lib/contracts";
import { explain } from "@/lib/errors";
import { fmt, short } from "@/lib/format";
import { usePrivacy } from "./Privacy";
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
          <p className="mb-1 px-3 text-xs font-medium text-muted">{group}</p>
          <ul>{items.map(([href, label, Icon]) => {
            const on = path === href;
            return <li key={href}><Link href={href} onClick={onPick} aria-current={on ? "page" : undefined} className={cx("flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm", on ? "bg-primary font-semibold text-on-primary" : "text-muted hover:bg-surface hover:text-text")}><Icon size={17} aria-hidden />{label}</Link></li>;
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
  return <span className={cx("num whitespace-nowrap", data?.value === 0n ? "text-gold" : "text-muted", className)}>{data ? fmt(data.value, 18, 4) : "…"} tBNB</span>;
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
        <summary className="num flex min-h-11 list-none items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium"><span className="size-2 shrink-0 rounded-full bg-ok" aria-hidden /><span className="grid leading-tight sm:flex sm:items-center sm:gap-2"><span className="whitespace-nowrap">{short(address)}</span><Gas of={address} className="text-xs sm:border-l sm:border-line sm:pl-2 sm:text-sm" /></span><span className="sr-only">, wallet menu</span></summary>
        <div className="absolute right-0 z-30 mt-2 grid w-64 gap-1 rounded-card border border-line bg-raised p-2 text-sm">
          <p className="num break-all px-2 py-1 text-xs text-muted">{address}</p>
          <button type="button" className="min-h-10 rounded-md px-2 text-left hover:bg-surface" onClick={() => void navigator.clipboard.writeText(address)}>Copy address</button>
          <button type="button" className="min-h-10 rounded-md px-2 text-left hover:bg-surface" onClick={() => disconnect()}>Disconnect</button>
          {others.length > 0 && <div className="mt-1 border-t border-line px-2 py-2"><p className="text-xs text-muted">Your other connected accounts. Switch in your wallet.</p><ul>{others.map((a) => <li key={a} className="num flex items-center justify-between gap-2 pt-2"><span>{short(a)}</span><Gas of={a} /></li>)}</ul></div>}
        </div>
      </details>
    );
  }
  const found = connectors.filter((c) => c.id !== "injected");
  const list = found.length ? found : connectors;
  if (list.length > 1) return (
    <details className="relative">
      <summary className="flex min-h-11 list-none items-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary">Connect wallet</summary>
      <div className="absolute right-0 z-30 mt-2 grid w-56 gap-1 rounded-card border border-line bg-raised p-2 text-sm">{list.map((c) => <button key={c.uid} type="button" className="min-h-10 rounded-md px-2 text-left hover:bg-surface" onClick={() => connect({ connector: c, chainId: CHAIN_ID })}>{c.name}</button>)}</div>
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
    <div className="mx-auto min-h-dvh max-w-[1440px] lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-lg bg-primary px-4 py-3 text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 overflow-y-auto border-r border-line px-4 py-6 lg:flex">
        <Link href="/" className="px-2"><Image src="/brand/cipherfi-lockup-dark.svg" alt="CipherFi home" width={148} height={40} priority className="h-9 w-auto" /></Link>
        <Nav />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-line bg-bg px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <button type="button" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)} className="grid size-11 place-items-center rounded-lg border border-line">{open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}<span className="sr-only">Menu</span></button>
            <Link href="/"><Image src="/brand/cipherfi-icon-dark.svg" alt="CipherFi home" width={32} height={32} /></Link>
          </div>
          <span className="hidden items-center gap-2 text-sm text-gold sm:flex"><span className="size-2 rounded-full bg-gold" aria-hidden /><span className="whitespace-nowrap">BNB testnet<span className="hidden lg:inline">. Tokens have no value.</span></span></span>
          <div className="flex items-start gap-2"><RevealToggle /><Wallet /></div>
        </header>
        {open && <div id="mobile-nav" className="border-b border-line bg-bg p-4 lg:hidden"><Nav onPick={() => setOpen(false)} /></div>}
        <main id="main" className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 py-6 sm:px-6">
          {!deployed && <Note tone="warn">CipherFi&apos;s contracts are not deployed to BNB testnet yet, so actions are switched off. Nothing on these pages is sample data.</Note>}
          {children}
        </main>
      </div>
    </div>
  );
}

export function Page({ title, children, intro }: { title: string; intro: string; children: ReactNode }) {
  return <><div><h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1><p className="mt-1 max-w-2xl text-sm text-muted">{intro}</p></div>{children}</>;
}

/** Shows children only with a connected wallet on a live deployment. */
export function Gate({ children, what }: { children: ReactNode; what: string }) {
  const { address } = useConnection();
  const mounted = useMounted();
  if (!mounted || !address) return <section className="rounded-card border border-line bg-surface p-5"><p className="font-medium">Connect a wallet to {what}</p><p className="mb-4 mt-1 text-sm text-muted">Your numbers are decrypted only in this browser tab, after you sign a free read permit.</p><div className="justify-self-start [&>div]:justify-items-start"><Wallet /></div></section>;
  if (!deployed) return null;
  return children;
}
