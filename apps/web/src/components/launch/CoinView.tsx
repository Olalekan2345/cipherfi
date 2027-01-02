"use client";
import { useState } from "react";
import type { Address } from "viem";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { coinAbi, launchAbi } from "@/generated/abis";
import { CopyIcon } from "@/components/CopyButton";
import { useSecrets } from "@/components/Privacy";
import { Token } from "@/components/Token";
import { AmountField, Badge, Button, Card, Empty, Note, Private, Row, Skeleton, Status, Tabs, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { addrUrl } from "@/lib/config";
import { ASSETS, D, assetByToken } from "@/lib/contracts";
import { CROWD, OPENING, PATIENCE, PER_CALL, SETTLED, UNDONE, clock, famous, guess, impact, partOf, phase, type Coin, type Round } from "@/lib/coins";
import { useAccount } from "@/lib/data";
import { useFlow, type Flow } from "@/lib/flow";
import { addressError, amountError } from "@/lib/form";
import { checkAddress, fmt, parseAmount, short, when } from "@/lib/format";
import { CoinPicture } from "./CoinPicture";
import { big, capOf, people } from "./List";
import { PriceChart } from "./PriceChart";
import { useCoin, type Face, type Mine } from "./useCoins";

const at = { address: D.launch, abi: launchAbi } as const;
type Props = { id: bigint; me: Address; coin: Coin; face: Face; money: string };
const named = (n: number) => (n ? `round ${n}` : "launch");
const chunks = <T,>(l: T[], n: number) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n));

export function CoinView({ id, me }: { id: bigint; me: Address }) {
  const q = useCoin(id, me), now = useNow(1), { coin, face } = q;
  if (q.missing) return <Card><Empty title="There is no such token" action={<Back />}>The link may be wrong.</Empty></Card>;
  if (q.failed) return <Note tone="warn">Couldn&apos;t load this token. It retries by itself.</Note>;
  if (!coin || !face || !q.rounds || !q.now) return <Card><Skeleton rows={5} /></Card>;
  const money = assetByToken(coin.money)?.symbol ?? "", p = { id, me, coin, face, money }, half = (coin.supply - (coin.supply * BigInt(coin.share)) / 10_000n) / 2n;
  return (
    <div className="grid gap-5">
      <Back />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="grid min-w-0 gap-5">
          <Card>
            <div className="flex flex-wrap items-center gap-5">
              <CoinPicture face={face} size={88} />
              <div className="min-w-0 flex-1 basis-44">
                <h2 className="truncate text-3xl font-extrabold tracking-tight sm:text-4xl"><bdi>{face.name}</bdi></h2>
                <p className="num mt-1 text-muted">{face.symbol}, launched {when(coin.createdAt)}</p>
              </div>
              <Badge tone={coin.live ? "ok" : coin.failed ? "muted" : "gold"}>{coin.live ? "Trading" : coin.failed ? "Didn't start" : "Launching"}</Badge>
            </div>
            <div className="mt-5"><Note tone={famous(face.name, face.symbol) ? "warn" : "info"}>{famous(face.name, face.symbol) ? "This is not the well-known token with that name. " : ""}Made by <a className="num font-semibold underline underline-offset-2" href={addrUrl(coin.creator)} target="_blank" rel="noreferrer">{short(coin.creator)}</a>, not by CipherFi. Anyone can launch a token and call it anything.</Note></div>
            {coin.live && <div className="mt-6"><PriceChart rounds={q.rounds} from={q.from} money={money} symbol={face.symbol} /></div>}
            <div className="mt-4 divide-y divide-line">
              <Row label="Token address"><span className="num inline-flex items-center gap-1"><a className="inline-flex items-center gap-1 underline underline-offset-4" href={addrUrl(coin.token)} target="_blank" rel="noreferrer">{short(coin.token)}<ExternalLink size={13} aria-hidden /><span className="sr-only">(BscScan, opens in a new tab)</span></a><CopyIcon text={coin.token} label="Copy token address" /></span></Row>
              <Row label="Supply, fixed"><span className="num">{big(coin.supply)} {face.symbol}</span></Row>
              <Row label={coin.live || coin.failed ? "Creator kept" : "Creator keeps"}><span className="num">{coin.share / 100}%</span></Row>
              {!coin.live && !coin.failed && <><Row label="Split between everyone who joins"><span className="num">{fmt(half, 6, 0)} {face.symbol}</span></Row><Row label="Into the pool, with all the money raised"><span className="num">{fmt(half, 6, 0)} {face.symbol}</span></Row></>}
              {coin.live && <><Row label="All tokens together"><span className="num">{fmt(capOf(coin), 6, 2)} {money}</span></Row><Row label="In the pool, for good"><span className="num">{fmt(coin.poolMoney, 6, 2)} {money} and {big(coin.poolTokens)} {face.symbol}</span></Row></>}
            </div>
          </Card>
          {!coin.live && <RoundBox {...p} round={q.now} before={q.before} now={now} />}
          <MyOrders {...p} mine={q.mine} />
        </div>
        <div className="grid min-w-0 gap-5">
          <Trade {...p} round={q.now} mine={q.mine.find((m) => m.n === coin.round)} balance={q.balance} now={now} />
          {coin.live && <RoundBox {...p} round={q.now} before={q.before} now={now} />}
          {q.balance && !/^0x0*$/.test(q.balance) && <SendCoin {...p} balance={q.balance} />}
        </div>
      </div>
    </div>
  );
}
const Back = () => <a href="#all" className="inline-flex min-h-10 w-fit items-center gap-2 font-semibold underline-offset-4 hover:underline"><ArrowLeft size={16} aria-hidden />All tokens</a>;

// ------------------------------------------------------------------ putting an order in

function Trade({ id, coin: c, face, money, round: r, mine, balance, now }: Props & { round: Round; mine?: Mine; balance?: `0x${string}`; now: number }) {
  const f = useFlow(), a = useAccount(), [side, setSide] = useState<"buy" | "sell">("buy"), [text, setText] = useState(""), [hasty, setHasty] = useState<boolean>();
  const launching = c.round === 0, buying = launching || side === "buy", i = ASSETS.findIndex((t) => t.token.toLowerCase() === c.money.toLowerCase());
  const [held, inMoney, inTokens] = useSecrets([{ handle: balance, contract: D.pay }, { handle: mine?.order.money, contract: D.pay }, { handle: mine && !launching ? mine.order.tokens : undefined, contract: D.pay }]);
  const have = buying ? a.balances[i] : held.value, v = text ? parseAmount(text) : undefined, bad = amountError(v, have), quick = hasty ?? mine?.order.hasty ?? false;
  const title = launching ? "Join the launch" : "Trade", p = phase(c, r, now);
  const go = () => f.run(async (x) => {
    await x.allow(c.money, D.launch, "Cipher Launch"); // also when selling, so the permission doesn't tell which one it was
    const e = await x.encrypt(D.launch, buying ? [v!, 0n] : [0n, v!]);
    const rc = await x.send(launching ? `Join launch of ${face.symbol}` : `Trade ${face.symbol} in round ${c.round}`, { ...at, functionName: "order", args: [id, e.handles[0], e.handles[1], e.proof, !launching && quick] });
    setText("");
    return x.settle(rc, buying ? c.money : c.token, "Your order holds nothing: your encrypted balance was too low.", "out", buying ? undefined : { symbol: face.symbol, via: D.pay });
  });
  const back = () => f.run(async (x) => { await x.send(`Take back order in ${face.symbol}`, { ...at, functionName: "takeBack", args: [id] }); return "Everything you had in this round is back in your balance."; });
  if (c.failed) return null;
  if (!c.live && (!launching || p !== "collecting")) return <Card title={title}><p className="text-muted">The launch is over. Trading starts as soon as the total is opened.</p>{mine && <div className="mt-3"><Row label="You put in"><Private value={inMoney.value} unit={money} /></Row></div>}</Card>;
  return (
    <Card title={title} aside={!launching && <span className="num text-sm text-muted">Round {c.round}</span>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        {!launching && <Tabs<"buy" | "sell"> label="Buy or sell" value={side} onChange={(s) => { setSide(s); setText(""); }} items={[["buy", "Buy"], ["sell", "Sell"]]} />}
        <AmountField label={launching ? "You put in" : buying ? "You pay" : "You sell"} unit={buying ? money : face.symbol} value={text} onChange={setText} max={have} error={bad} hint={launching ? "Nobody sees this amount. Everyone pays the same price." : "Nobody sees this amount, or whether you buy or sell."} />
        {!launching && !!v && !bad && <div className="divide-y divide-line">
          <Row label="You get about"><span className="num">{fmt(guess(c, buying, v), 6, 4)} {buying ? face.symbol : money}</span></Row>
          <Row label={buying ? "Price you pay" : "Price you get"}><span className="num">{impact(c, buying, v).toFixed(1)}% {buying ? "above" : "below"} now</span></Row>
          <p className="pt-2.5 text-[13px] text-muted">Worked out as if nobody else trades in this round. Other orders change it. 1% goes to the creator.</p>
        </div>}
        {!launching && <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-raised p-4 text-sm"><input type="checkbox" checked={quick} onChange={(e) => setHasty(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-ink" /><span><span className="font-semibold">Don&apos;t wait for {CROWD} people</span><span className="mt-0.5 block text-muted">Faster, but less private: with fewer people, others can work out your amount from the round&apos;s total.</span></span></label>}
        <Button type="submit" busy={f.busy} disabled={!v || !!bad}>{launching ? (mine ? "Add more" : "Put in") : buying ? `Buy ${face.symbol}` : `Sell ${face.symbol}`}</Button>
      </form>
      {mine && <div className="mt-4 border-t border-line pt-2">
        <div className="divide-y divide-line"><Row label={launching ? "You have put in" : "You pay in this round"}><Private value={inMoney.value} unit={money} /></Row>{!launching && <Row label="You sell in this round"><Private value={inTokens.value} unit={face.symbol} /></Row>}</div>
        <Button kind="secondary" className="mt-2" busy={f.busy} onClick={back}>Take it back</Button>
      </div>}
      <div className="mt-4 empty:hidden"><Status state={f.state} /></div>
      <div className="mt-4 border-t border-line pt-2"><Row label={`Your ${face.symbol}`}><Private value={balance ? held.value : 0n} unit={face.symbol} /></Row></div>
    </Card>
  );
}

// ------------------------------------------------------------------ ending a round

/** Closes the round if needed, opens its totals with Zama's proof, settles it and pays everyone in it. */
async function finish(x: Flow, { id, me, face, money }: Props): Promise<string> {
  const coin = () => x.read<Coin>({ ...at, functionName: "coin", args: [id] }), round = (n: number) => x.read<Round>({ ...at, functionName: "round", args: [id, n] });
  let c = await coin(), n = c.round - 1;
  if (n < 0 || (await round(n)).stage !== OPENING) {
    await x.send(`Close ${named(c.round)} of ${face.symbol}`, { ...at, functionName: "close", args: [id] });
    c = await coin(); n = c.round - 1;
  }
  let r = await round(n);
  const joined = await x.read<Address[]>({ ...at, functionName: "tradersOf", args: [id, n] });
  const mine = (a: string) => a.toLowerCase() === me.toLowerCase(), all = [...joined.filter(mine), ...joined.filter((a) => !mine(a))];
  let [first, ...rest] = chunks(all, PER_CALL);
  if (r.stage === OPENING) {
    const { values, proof } = await x.openAll(n ? [r.moneyIn, r.tokensIn] : [r.moneyIn]);
    await x.send(`Settle ${named(n)} of ${face.symbol}`, { ...at, functionName: "settle", args: [id, values[0], values[1] ?? 0n, proof, first ?? []] });
    r = await round(n);
  } else rest = first ? [first, ...rest] : rest;
  for (const who of rest) await x.send(`Collect from ${named(n)} of ${face.symbol}`, { ...at, functionName: "payOut", args: [id, n, who] });
  if (r.stage === UNDONE) return n ? "This round was undone. Everyone has their order back." : "The launch didn't work out. Everyone has their money back.";
  return n ? `Done. ${fmt(r.money, 6, 2)} ${money} and ${fmt(r.tokens, 6, 2)} ${face.symbol} were traded in this round, and everyone was paid.` : `Done. ${fmt(r.money, 6, 2)} ${money} was raised, everyone has their tokens, and trading is open.`;
}

function RoundBox({ round: r, before, now, ...p }: Props & { round: Round; before?: Round; now: number }) {
  const f = useFlow(), { coin: c, face, id } = p, stage = phase(c, r, now), stuck = before?.stage === OPENING, launching = c.round === 0;
  const go = () => f.run((x) => finish(x, p));
  const undo = () => f.run(async (x) => {
    const n = c.round - 1, who = await x.read<Address[]>({ ...at, functionName: "tradersOf", args: [id, n] });
    await x.send(`Undo ${named(n)} of ${face.symbol}`, { ...at, functionName: "undo", args: [id] });
    for (const part of chunks([...who], PER_CALL)) await x.send(`Collect from ${named(n)} of ${face.symbol}`, { ...at, functionName: "payOut", args: [id, n, part] });
    return "Undone. Everyone has their order back.";
  });
  const shown = stuck ? c.round - 1 : c.round, title = c.failed || !shown ? "The launch" : `Round ${shown}`;
  const left = launching ? Math.max(0, c.minBuyers - r.traders) : Math.max(0, CROWD - r.traders);
  return (
    <Card title={title} aside={stage === "collecting" && (launching || r.traders > 0) ? <Badge tone="gold"><span className="num">{clock(r.endsAt - now)}</span></Badge> : undefined}>
      <div className="grid gap-4">
        {c.failed ? <p className="text-muted">Too few people joined, so nothing was sold and no amount was shown.</p>
          : stuck ? <p className="text-muted">{c.round > 1 ? "This round is closed." : "The launch is closed."} Zama opens {c.round > 1 ? "its two totals" : "the total"}, and then everyone is paid. Anyone can do it.</p>
          : launching ? <p className="text-muted">{people(r.traders)} taking part. {left ? `${left} more needed, or everyone gets their money back.` : "Enough to start."} {stage === "ready" && "The time is up. Anyone can finish it."}</p>
          : !r.traders ? <p className="text-muted">The next round starts with the first order and collects orders for 2 minutes.</p>
          : <p className="text-muted">{people(r.traders)} in this round. {stage === "collecting" ? (left ? `It needs ${left} more, unless everyone in it chose not to wait.` : "It can be settled when the time is up.") : stage === "waiting" ? `The time is up, but it needs ${left} more, or everyone in it must choose not to wait.` : "The time is up. Anyone can finish it."}</p>}
        {!c.failed && (stuck || stage === "ready") && <Button busy={f.busy} onClick={go}>{stuck ? "Open the result" : launching ? "Finish the launch" : "Finish the round"}</Button>}
        {stuck && now > before.closedAt + PATIENCE && <Button kind="secondary" busy={f.busy} onClick={undo}>Undo it and give everything back</Button>}
        {!c.failed && <p className="text-[13px] text-muted">Public: who takes part, and the round&apos;s totals once it ends. Hidden for good: what each person did.</p>}
        <Status state={f.state} />
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ what happened to my orders

function MyOrders({ id, me, coin: c, face, money, mine }: Props & { mine: Mine[] }) {
  const f = useFlow(), rows = mine.filter((m) => m.round.stage === SETTLED || m.round.stage === UNDONE).slice(-10).reverse();
  const values = useSecrets(rows.flatMap((m) => [{ handle: m.order.money, contract: D.pay }, { handle: m.n ? m.order.tokens : undefined, contract: D.pay }]));
  if (!rows.length) return null;
  const collect = (n: number) => f.run(async (x) => { await x.send(`Collect from ${named(n)} of ${face.symbol}`, { ...at, functionName: "payOut", args: [id, n, [me]] }); return "Collected. It is in your balance."; });
  return (
    <Card title="My orders">
      <ul className="divide-y divide-line">{rows.map(({ n, order: o, round: r }, i) => {
        const paid = values[i * 2].value, sold = n ? values[i * 2 + 1].value : 0n, back = r.stage === UNDONE, got = [[paid, partOf(paid ?? 0n, r.money, r.tokensOut), money, face.symbol], [sold, partOf(sold ?? 0n, r.tokens, r.moneyOut), face.symbol, money]] as const;
        return (
          <li key={n} className="grid gap-2 py-3.5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="num font-bold">{n ? `Round ${n}` : "Launch"} <span className="font-normal text-muted">{when(r.closedAt)}</span></p>{back ? <Badge>{o.paid ? "Given back" : "Undone"}</Badge> : o.paid ? <Badge tone="ok">Paid out</Badge> : <Badge tone="gold">Ready to collect</Badge>}</div>
            {paid === undefined || sold === undefined ? <p className="text-[15px]">What you did is encrypted: <Private /></p>
              : paid + sold === 0n ? <p className="text-[15px] text-muted">This order held nothing.</p>
              : got.map(([v, out, from, to]) => !!v && <p key={from} className="num text-[15px]">{back ? <>{fmt(v, 6, 4)} <Token symbol={from} size={16} /> given back</> : <>{fmt(v, 6, 4)} <Token symbol={from} size={16} /> became <span className="font-bold">{fmt(out, 6, 4)} <Token symbol={to} size={16} /></span></>}</p>)}
            {!o.paid && <Button kind="secondary" className="justify-self-start" busy={f.busy} onClick={() => collect(n)}>Collect</Button>}
          </li>
        );
      })}</ul>
      {c.round > 10 && mine.length > 10 && <p className="mt-3 text-[13px] text-muted">Your last ten orders.</p>}
      <div className="mt-4 empty:hidden"><Status state={f.state} /></div>
    </Card>
  );
}

function SendCoin({ me, coin: c, face, balance }: Props & { balance: `0x${string}` }) {
  const f = useFlow(), [to, setTo] = useState(""), [text, setText] = useState(""), [held] = useSecrets([{ handle: balance, contract: D.pay }]);
  const who = checkAddress(to), badTo = addressError(to, me), v = text ? parseAmount(text) : undefined, bad = amountError(v, held.value);
  const go = () => f.run(async (x) => {
    const e = await x.encrypt(c.token, [v!]);
    const rc = await x.send(`Send ${face.symbol}`, { address: c.token, abi: coinAbi, functionName: "confidentialTransfer", args: [who!, e.handles[0], e.proof] });
    setText(""); setTo("");
    return x.settle(rc, c.token, "Nothing was sent: your encrypted balance was too low.", "out", { symbol: face.symbol, via: D.pay });
  });
  return (
    <Card title={`Send ${face.symbol}`}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <TextField label="To" value={to} onChange={setTo} error={badTo} placeholder="0x…" />
        <AmountField label="Amount" unit={face.symbol} value={text} onChange={setText} max={held.value} error={bad} hint="Who you send to is public. The amount isn't." />
        <Button type="submit" kind="secondary" busy={f.busy} disabled={!who || !!badTo || !v || !!bad}>Send</Button>
        <Status state={f.state} />
      </form>
    </Card>
  );
}
