"use client";
import Image from "next/image";
import { Fragment, useEffect, useRef } from "react";
import { ChevronDown, ExternalLink, LogOut, Smartphone, Wallet as WalletIcon } from "lucide-react";
import type { Address } from "viem";
import { useBalance, type Connector } from "wagmi";
import { CHAIN_ID, addrUrl } from "@/lib/config";
import { fmt, short } from "@/lib/format";
import { PHONE } from "@/lib/phone";
import { CopyButton } from "./CopyButton";
import { Token } from "./Token";
import { cx } from "./ui";

/** Testnet BNB pays for gas, so it is always in view. Gold when there is none. */
function Gas({ of, className }: { of: Address; className?: string }) {
  const { data } = useBalance({ address: of, chainId: CHAIN_ID, query: { refetchInterval: 15_000 } });
  return <span className={cx("num whitespace-nowrap", data?.value === 0n ? "text-gold" : "text-muted", className)}><Token symbol="tBNB" size={15}>{data ? fmt(data.value, 18, 4) : "…"} tBNB</Token></span>;
}

/** All 40 characters in two rows of five groups, with the ends bold because people compare those. Selecting it copies no gaps. */
function FullAddress({ of }: { of: Address }) {
  return (
    <div className="@container rounded-lg bg-raised">
      {/* --gap is what 22 letters leave over, shared between five gaps, so both rows reach the right edge. */}
      <p className="whitespace-normal py-3 pl-[calc(1rem+2ch+var(--gap))] font-mono text-[15px] leading-7 text-muted -indent-[calc(2ch+var(--gap))] [--gap:calc((100cqw-2rem-22ch)/5)]">
        <span className="mr-(--gap)">0x</span>
        {of.slice(2).match(/.{4}/g)!.map((g, i) => <Fragment key={i}><span className={cx(i % 5 < 4 && "mr-(--gap)", (i === 0 || i === 9) && "font-bold text-text")}>{g}</span>{i === 4 && <wbr />}</Fragment>)}
      </p>
    </div>
  );
}

const row = "flex min-h-11 w-full items-center gap-3 rounded-lg px-4 text-left text-[15px] font-semibold hover:bg-raised";

/** The connected account: a pill in the header that opens its details. Closes on Escape or a click elsewhere. */
export function WalletMenu({ address, others, connector, onDisconnect }: { address: Address; others: readonly Address[]; connector?: Connector; onDisconnect: () => void }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) box.current.open = false; };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && box.current?.open) { box.current.open = false; box.current.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, []);
  return (
    <details ref={box} className="group relative">
      <summary className="num flex min-h-11 list-none items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-bold group-open:border-text">
        <span className="size-2 shrink-0 rounded-full bg-ok" aria-hidden />
        <span className="grid leading-tight sm:flex sm:items-center sm:gap-2"><span className="whitespace-nowrap">{short(address)}</span><Gas of={address} className="text-xs sm:border-l sm:border-line sm:pl-2 sm:text-sm" /></span>
        <ChevronDown size={15} className="hidden shrink-0 text-muted group-open:rotate-180 sm:block" aria-hidden /><span className="sr-only">, wallet menu</span>
      </summary>
      <div className="absolute right-0 z-30 mt-2 grid w-[min(20rem,calc(100vw-2rem))] gap-2 rounded-card border border-line bg-surface p-3 shadow-[0_24px_60px_-20px_rgb(20_21_28/0.35)]">
        <div className="flex items-center gap-3 px-4 pb-1 pt-2">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-raised" aria-hidden>{connector?.icon ? <Image src={connector.icon.trim()} alt="" width={44} height={44} unoptimized className="size-full" /> : connector?.id === PHONE ? <Smartphone size={20} /> : <WalletIcon size={20} />}</span>
          <div className="min-w-0"><p className="truncate text-[17px] font-bold leading-tight">{!connector || connector.id === "injected" ? "Browser wallet" : connector.name}</p><p className="mt-0.5 text-sm text-muted">Connected on BNB testnet</p></div>
        </div>
        <FullAddress of={address} />
        <CopyButton text={address} label="Copy address" done="Address copied" blocked="Your browser blocked copying. Select the address above instead." className="w-full" />
        <div className="mt-1 grid border-t border-line pt-2">
          <a href={addrUrl(address)} target="_blank" rel="noreferrer" className={row}><ExternalLink size={17} className="text-muted" aria-hidden />View on BscScan</a>
          <button type="button" className={row} onClick={onDisconnect}><LogOut size={17} className="text-muted" aria-hidden />Disconnect</button>
        </div>
        {others.length > 0 && <div className="border-t border-line px-4 pb-1 pt-3"><p className="text-[13px] leading-snug text-muted">Other connected accounts. Switch in your wallet.</p><ul className="mt-1 text-sm font-semibold">{others.map((a) => <li key={a} className="num flex min-h-9 items-center justify-between gap-2"><span>{short(a)}</span><Gas of={a} /></li>)}</ul></div>}
      </div>
    </details>
  );
}
