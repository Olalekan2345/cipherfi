"use client";
import { useState } from "react";
import type { Address } from "viem";
import { Badge, Button, Card, Empty, Note, Skeleton, Tabs } from "@/components/ui";
import { Token } from "@/components/Token";
import { useNow } from "@/components/useNow";
import { assetByToken } from "@/lib/contracts";
import { clock, phase, priceOf, showPrice, type Coin } from "@/lib/coins";
import { short } from "@/lib/format";
import { CoinPicture } from "./CoinPicture";
import { useCoins, type Listed } from "./useCoins";

const PAGE = 24;
export const big = (units: bigint) => (Number(units) / 1e6).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
export const capOf = (c: Coin) => (c.poolTokens ? (c.supply * c.poolMoney) / c.poolTokens : 0n);
export const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export function List({ me }: { me: Address }) {
  const [view, setView] = useState<"all" | "mine">("all"), [many, setMany] = useState(PAGE), now = useNow(5), { all, total, loading, failed } = useCoins(me, many);
  const rows = view === "mine" ? all.filter((c) => c.mine) : all;
  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,360px)_auto] sm:justify-between">
        <Tabs<"all" | "mine"> label="Which tokens" value={view} onChange={setView} items={[["all", "All tokens"], ["mine", "My tokens"]]} />
        <Button onClick={() => { window.location.hash = "new"; }}>Launch a token</Button>
      </div>
      {failed ? <Note tone="warn">Couldn&apos;t load the tokens. It retries by itself.</Note> : loading ? <Card><Skeleton rows={4} /></Card>
        : !rows.length ? <Card><Empty title={view === "all" ? "No token has been launched yet" : "You have no launched tokens yet"}>{view === "all" ? "Make the first one. It takes a name, a picture and one confirmation." : "Tokens you launch, buy or receive appear here."}</Empty></Card>
        : <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{rows.map((r) => <li key={String(r.id)}><CoinCard {...r} now={now} /></li>)}</ul>}
      {view === "all" && total > many && <Button kind="secondary" className="justify-self-start" onClick={() => setMany(many + PAGE)}>Show more</Button>}
      <Note>Anyone can launch a token and give it any name or picture. CipherFi doesn&apos;t check or endorse them. They are test tokens and have no value.</Note>
    </div>
  );
}

function CoinCard({ id, coin: c, round: r, face, now }: Listed & { now: number }) {
  const money = assetByToken(c.money)?.symbol ?? "", price = priceOf(c.poolMoney, c.poolTokens), p = phase(c, r, now), launching = c.round === 0;
  const facts: [string, React.ReactNode][] = c.failed ? [["Result", "Too few buyers. Everyone gets their money back"]]
    : launching ? [["Raised so far", "Hidden until it ends"], ["Taking part", `${people(r.traders)}, needs ${c.minBuyers}`]]
    : !c.live ? [["Raised", "Being opened"]]
    : [["Price", <span key="p" className="num inline-flex items-center gap-1.5">{price === undefined ? "" : showPrice(price)} <Token symbol={money} size={16} /></span>], ["All tokens together", <span key="c" className="num">{big(capOf(c))} {money}</span>]];
  return (
    <a href={`#${id}`} className="group grid h-full content-start gap-4 rounded-card border border-line/60 bg-surface p-5 transition-colors hover:border-text">
      <span className="flex items-center gap-3.5">
        <CoinPicture face={face} />
        <span className="min-w-0 flex-1"><bdi className="block truncate text-xl font-bold tracking-tight">{face.name}</bdi><span className="num block truncate text-[15px] text-muted">{face.symbol}, by {short(c.creator)}</span></span>
      </span>
      <span className="grid gap-1.5 text-[15px]">{facts.map(([l, v]) => <span key={l} className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-muted">{l}</span><span className="font-bold">{v}</span></span>)}</span>
      <span className="mt-auto">{c.failed ? <Badge>Didn&apos;t start</Badge> : launching && p === "collecting" ? <Badge tone="gold">Launch ends in {clock(r.endsAt - now)}</Badge> : launching ? <Badge tone="gold">Launch ended, ready to open</Badge> : !c.live ? <Badge tone="gold">Opening the total</Badge> : <Badge tone="ok">Trading{r.traders ? `, ${r.traders} in this round` : ""}</Badge>}</span>
    </a>
  );
}
