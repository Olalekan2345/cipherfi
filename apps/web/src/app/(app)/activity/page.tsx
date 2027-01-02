"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Droplets, ExternalLink, FileText, Gavel, Handshake, IdCard, KeyRound, Landmark, Lock, LockOpen, PiggyBank, Repeat, Rocket, Scissors, Search, Shapes, Users, type LucideIcon } from "lucide-react";
import { getAddress } from "viem";
import { useConnection } from "wagmi";
import { CopyIcon } from "@/components/CopyButton";
import { STATE } from "@/components/History";
import { Gate, Page } from "@/components/Shell";
import { Statement } from "@/components/Statement";
import { TokenIcon, symbolIn } from "@/components/Token";
import { Button, Card, Empty, Note, Skeleton, cx } from "@/components/ui";
import { useEvents } from "@/components/useEvents";
import { addrUrl, txUrl } from "@/lib/config";
import { short, when } from "@/lib/format";
import { KINDS, MAIN, join, matches, type Item, type Kind } from "@/lib/history";
import { review } from "@/lib/log";
import { nodes } from "@/lib/nodes";

const ICON: Record<Kind, LucideIcon> = { send: ArrowUpRight, receive: ArrowDownLeft, encrypt: Lock, decrypt: LockOpen, payroll: Banknote, deals: FileText, swap: ArrowLeftRight, lend: Landmark, save: PiggyBank, passport: IdCard, loans: Handshake, sales: Gavel, launch: Rocket, duel: Scissors, team: Users, pilot: Repeat, access: KeyRound, tokens: Droplets, other: Shapes };
const START: Partial<Record<Kind, [text: string, href: string, action: string]>> = {
  send: ["Payments you make appear here.", "/payments", "Send a payment"], receive: ["Money others send you appears here.", "/payments", "Share your payment link"],
  encrypt: ["Tokens you make private appear here.", "/shield", "Encrypt tokens"], decrypt: ["Tokens you make public again appear here.", "/shield", "Decrypt tokens"],
};
const FEW = 4;

export default function Activity() {
  return <Page app="activity"><Gate app="activity"><Transactions /><Statement /></Gate></Page>;
}

function Transactions() {
  const { address } = useConnection();
  const sent = useQuery({ queryKey: ["history", address, 300], enabled: !!address, refetchInterval: 15_000, queryFn: () => review(address, 300, nodes) });
  const { found, state, further } = useEvents(address);
  const [kind, setKind] = useState<Kind | "all">("all"), [text, setText] = useState("");
  const items = useMemo(() => join(sent.data ?? [], found), [sent.data, found]);
  const hits = text.trim() ? items.filter((i) => matches(i, text, when(i.at, 1))) : items;
  const groups = (Object.keys(KINDS) as Kind[]).map((k) => ({ k, list: hits.filter((i) => i.kind === k) }));
  const chips = groups.filter((g) => g.list.length || MAIN.includes(g.k) || g.k === kind);
  const shown = kind === "all" ? groups.filter((g) => g.list.length) : groups.filter((g) => g.k === kind);
  return (
    <Card title="Your transactions" aside={<a href={addrUrl(address!)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 text-[15px] font-bold underline underline-offset-4">Your wallet on BscScan<ExternalLink size={14} aria-hidden /></a>}>
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute inset-y-0 left-5 my-auto text-muted" aria-hidden />
        <input type="search" aria-label="Search your transactions" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, wallet, token or date" autoComplete="off" spellCheck={false} className="min-h-12 w-full min-w-0 rounded-full border border-line bg-raised pl-12 pr-5 text-[15px] placeholder:text-muted" />
      </div>
      <div role="group" aria-label="Show" className="mt-4 flex flex-wrap gap-2">
        <Chip on={kind === "all"} n={hits.length} onClick={() => setKind("all")}>All</Chip>
        {chips.map(({ k, list }) => <Chip key={k} on={kind === k} n={list.length} icon={ICON[k]} onClick={() => setKind(k)}>{KINDS[k]}</Chip>)}
      </div>

      <div className="mt-6 grid gap-6">
        {sent.isLoading ? <Skeleton rows={4} /> : !shown.length ? (
          text.trim() ? <Empty title="Nothing matches" action={<Button kind="secondary" onClick={() => setText("")}>Clear the search</Button>}>Try part of a wallet address, a token such as cUSDC, or a date such as 30 Dec.</Empty>
            : <Empty title={state === "reading" ? "Looking for your transactions" : "No transactions yet"}>Everything you do in CipherFi appears here with its link on BscScan.</Empty>
        ) : shown.map((g) => <Group key={`${g.k}${kind === "all"}`} kind={g.k} list={g.list} all={kind !== "all" || !!text.trim()} searching={!!text.trim()} />)}
      </div>

      <div className="mt-6 grid gap-3 border-t border-line pt-5 text-sm text-muted">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="max-w-prose">{state === "reading" ? "Looking on BNB testnet for payments others sent you. Newer ones show first." : state === "full" ? "The free node needs a break, so older ones may be missing. It tries again by itself." : state === "done" ? "This goes back to CipherFi's first day." : "This covers about the last day, and everything this browser has seen before."}</p>
          {state !== "done" && <Button kind="secondary" busy={state === "reading"} onClick={further}>{state === "reading" ? "Looking" : "Look a day further back"}</Button>}
        </div>
        <Note>Everyone can see these transactions, your address and the time. Amounts are public only where you encrypted or decrypted tokens. Everywhere else the chain holds an encrypted value.</Note>
      </div>
    </Card>
  );
}

function Chip({ on, n, icon: Icon, onClick, children }: { on: boolean; n: number; icon?: LucideIcon; onClick: () => void; children: string }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cx("inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[15px] font-semibold transition-colors", on ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-text hover:border-text")}>{Icon && <Icon size={16} aria-hidden />}{children}<span className={cx("num text-[13px]", on ? "opacity-80" : "text-muted")}>{n}</span></button>;
}

function Group({ kind, list, all, searching }: { kind: Kind; list: Item[]; all: boolean; searching: boolean }) {
  const [open, setOpen] = useState(all), Icon = ICON[kind], start = START[kind], rows = open || all ? list : list.slice(0, FEW);
  return (
    <section aria-label={KINDS[kind]}>
      <div className="flex items-center gap-3 rounded-full bg-raised p-1.5 pr-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-yellow"><Icon size={18} aria-hidden /></span>
        <h3 className="text-lg font-bold tracking-tight">{KINDS[kind]}</h3>
        <span className="num ml-auto text-sm text-muted">{list.length} {list.length === 1 ? "transaction" : "transactions"}</span>
      </div>
      {!list.length ? <div className="px-3 pt-2"><Empty title={searching ? "Nothing matches here" : "Nothing here yet"} action={!searching && start && <Link href={start[1]} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-[15px] font-semibold hover:border-text">{start[2]}</Link>}>{searching ? "Try the other groups, or clear the search." : start?.[0]}</Empty></div>
        : <ul className="divide-y divide-line px-1 sm:px-3">{rows.map((i) => <Line key={i.hash} i={i} />)}</ul>}
      {!all && list.length > FEW && <div className="px-1 pt-1 sm:px-3"><Button kind="quiet" className="px-0!" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show fewer" : `Show all ${list.length}`}</Button></div>}
    </section>
  );
}

function Line({ i }: { i: Item }) {
  const other = i.with.length === 1 ? short(getAddress(i.with[0])) : i.with.length > 1 ? `${i.with.length} wallets` : "", symbol = symbolIn(i.title);
  const towards = i.kind === "receive" || /received|for you|asked/i.test(i.title) ? "From" : i.kind === "send" || /sent/i.test(i.title) ? "To" : "With";
  return (
    <li className="grid items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="flex min-w-0 items-center gap-3">
        {symbol && <TokenIcon symbol={symbol} size={28} />}
        <div className="min-w-0"><p className="font-bold leading-snug">{i.title}</p><p className="num text-sm text-muted">{i.at ? when(i.at) : "Time not known"}{other && <span title={i.with.join("\n")}>. {towards} {other}</span>}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:contents">
        <div className="max-sm:order-last sm:justify-self-end">{STATE[i.state]}</div>
        <div className="flex items-center gap-1 sm:justify-self-end">
          <a href={txUrl(i.hash)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border border-line px-4 text-sm md:w-[264px] font-semibold hover:border-text"><span><span className="sr-only">{i.title}: </span>View on BscScan</span><span className="num ml-auto hidden text-muted md:inline">{short(i.hash)}</span><ExternalLink size={14} aria-hidden /><span className="sr-only">(opens in a new tab)</span></a>
          <CopyIcon text={txUrl(i.hash)} label="Copy this transaction's link" />
        </div>
      </div>
    </li>
  );
}
