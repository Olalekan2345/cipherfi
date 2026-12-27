"use client";
import Image from "next/image";
import { useId, useRef, type ReactNode } from "react";
import { ChevronRight, Smartphone, Wallet as WalletIcon, X } from "lucide-react";
import { useConnect, useConnectors, type Connector } from "wagmi";
import { CHAIN_ID } from "@/lib/config";
import { explain } from "@/lib/errors";
import { PHONE } from "@/lib/phone";
import { Button } from "./ui";

const row = "grid min-h-16 w-full grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-raised";
function Choice({ icon, name, note, onClick }: { icon: ReactNode; name: string; note: string; onClick: () => void }) {
  return <li><button type="button" className={row} onClick={onClick}><span className="grid size-11 place-items-center overflow-hidden rounded-xl bg-raised" aria-hidden>{icon}</span><span className="min-w-0"><span className="block truncate font-bold">{name}</span><span className="block text-sm leading-snug text-muted">{note}</span></span><ChevronRight size={18} className="text-muted" aria-hidden /></button></li>;
}

/** Lists the wallets in this browser, then a phone. Rendered only in the browser, after hydration. */
export function Connect() {
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const connectors = useConnectors();
  const { mutate: connect, isPending, error, reset } = useConnect();
  const named = connectors.filter((c) => c.id !== "injected" && c.id !== PHONE);
  const plain = "ethereum" in window ? connectors.filter((c) => c.id === "injected") : [];
  const here = named.length ? named : plain, phone = connectors.find((c) => c.id === PHONE);
  const onPhone = matchMedia("(pointer: coarse)").matches;
  // Close first: an open modal dialog would leave Privy's window behind it, out of reach.
  const pick = (connector: Connector) => { dialog.current?.close(); connect({ connector, chainId: CHAIN_ID }); };
  return (
    <div className="grid justify-items-end gap-1">
      <Button busy={isPending} onClick={() => { reset(); dialog.current?.showModal(); }}>Connect wallet</Button>
      {error && <p role="alert" className="max-w-64 text-right text-xs text-bad">{explain(error)}</p>}
      <dialog ref={dialog} aria-labelledby={title} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-card border border-line bg-surface p-0 text-left text-text shadow-[0_40px_90px_-30px_rgb(20_21_28/0.5)] backdrop:bg-ink/45">
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3 pl-3">
            <h2 id={title} className="text-2xl tracking-tight"><span className="thin">Connect a </span><span className="font-extrabold">wallet</span></h2>
            <button type="button" onClick={() => dialog.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-raised"><X size={18} aria-hidden /><span className="sr-only">Close</span></button>
          </div>
          <ul className="grid gap-1">
            {here.map((c) => <Choice key={c.uid} name={c.id === "injected" ? "Browser wallet" : c.name} note="In this browser" onClick={() => pick(c)} icon={c.icon ? <Image src={c.icon.trim()} alt="" width={44} height={44} unoptimized className="size-full" /> : <WalletIcon size={20} />} />)}
            {phone && <Choice name={onPhone ? "Wallet app" : "Phone wallet"} note={onPhone ? "Opens MetaMask, Trust Wallet and others" : "Scan a code with MetaMask, Trust Wallet and others"} onClick={() => pick(phone)} icon={<Smartphone size={20} />} />}
          </ul>
          <p className="mt-4 rounded-lg bg-raised px-4 py-3 text-sm leading-snug text-muted">{here.length || onPhone ? "" : "No browser wallet found. "}{onPhone ? "Wallet app" : "Phone"} connections go through Privy and WalletConnect. They can see your address, never your private balances.</p>
        </div>
      </dialog>
    </div>
  );
}
