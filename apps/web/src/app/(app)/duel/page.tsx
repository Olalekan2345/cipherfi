"use client";
import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import type { Address, Hex } from "viem";
import { parseEventLogs } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import paper from "@/art/moves/paper.webp";
import rock from "@/art/moves/rock.webp";
import scissors from "@/art/moves/scissors.webp";
import { duelAbi } from "@/generated/abis";
import { CopyButton } from "@/components/CopyButton";
import { Gate, Page } from "@/components/Shell";
import { useSecrets } from "@/components/Privacy";
import { useLast } from "@/components/useLast";
import { Token, TokenIcon } from "@/components/Token";
import { AmountField, Badge, Button, Card, Empty, Note, Private, SelectField, Skeleton, Status, Tabs, TextField, cx } from "@/components/ui";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D, assetByToken, hasDuel } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { HOUSE_MAX, MAX_STAKE, MOVES, OFF, OPEN, OVER, resultOf, story, type Game } from "@/lib/duel";
import { useFlow, type Flow } from "@/lib/flow";
import { ASSET_OPTIONS, addressError, amountError } from "@/lib/form";
import { checkAddress, fmt, parseAmount, short, when } from "@/lib/format";
import { nth } from "@/lib/numbers";

const at = { address: D.duel, abi: duelAbi, chainId: CHAIN_ID } as const, ART = [rock, paper, scissors], NOBODY = "0x0000000000000000000000000000000000000000" as Address;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const watch = (f: () => void) => { window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); };
type Row = { id: bigint; g: Game };
type Account = ReturnType<typeof useAccount>;

export default function DuelPage() {
  return <Page app="duel">{hasDuel ? <Gate app="duel"><Body /></Gate> : <Note tone="warn">This part isn&apos;t on BNB testnet yet. Everything else works as before.</Note>}</Page>;
}
function Body() {
  const a = useAccount(), me = a.address!, live = { enabled: hasDuel, refetchInterval: 6_000 };
  const hash = useSyncExternalStore(watch, () => window.location.hash.slice(1), () => ""), linked = /^[1-9]\d{0,9}$/.test(hash) ? BigInt(hash) : undefined;
  const count = useReadContract({ ...at, functionName: "count", query: live }), total = count.data ?? 0n;
  const recent = useReadContract({ ...at, functionName: "gamesFrom", args: [total, 40n], query: { ...live, enabled: hasDuel && total > 0n, select: (d) => d.map((g, i): Row => ({ id: total - BigInt(i), g: g as Game })) } });
  const own = useReadContract({ ...at, functionName: "gamesOf", args: [me], query: live }), ids = (own.data ?? []).slice(-20).reverse();
  const extra = linked && linked <= total && !ids.includes(linked) ? [linked] : [], asked = [...extra, ...ids];
  const mine = useReadContracts({ allowFailure: false, contracts: asked.map((id) => ({ ...at, functionName: "game", args: [id] }) as const), query: { ...live, enabled: asked.length > 0, select: (d) => d.map((g, i): Row => ({ id: asked[i], g: g as Game })) } });
  const known = useLast(mine.data), rows = known ?? [], open = useLast(recent.data) ?? [];
  const canJoin = ({ g }: Row) => g.stage === OPEN && !same(g.starter, me) && (same(g.rival, NOBODY) || same(g.rival, me));
  const all = [...rows, ...open.filter((o) => !rows.some((r) => r.id === o.id))], waiting = all.filter(canJoin).sort((x, y) => Number(same(y.g.rival, me)) - Number(same(x.g.rival, me)) || Number(y.id - x.id)), chosen = linked ? all.find((r) => r.id === linked) : undefined;
  const [picked, setPicked] = useState<bigint>(), joining = all.find((r) => r.id === picked && canJoin(r)) ?? (picked === undefined && chosen && canJoin(chosen) ? chosen : undefined);
  const loading = count.isLoading || own.isLoading || (asked.length > 0 && !known && mine.isLoading), failed = count.isError || own.isError || mine.isError;
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
      <PlayCard a={a} joining={joining} rows={rows} onLeave={() => { setPicked(0n); if (hash) window.location.hash = ""; }} />
      <div className="grid min-w-0 gap-5">
        {linked && chosen && !canJoin(chosen) && !same(chosen.g.starter, me) && <Note>{chosen.g.stage === OPEN ? "The game in this link is for another wallet." : "The game in this link is already over."}</Note>}
        <Card title="Waiting for someone">
          {loading ? <Skeleton rows={2} /> : failed ? <Note tone="warn">Couldn&apos;t load the games. It retries by itself.</Note> : !waiting.length ? <Empty title="No open game right now">Start one for anyone, or play the house.</Empty>
            : <ul className="divide-y divide-line">{waiting.slice(0, 8).map(({ id, g }) => <li key={String(id)} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><span><span className="num block font-bold">{fmt(g.stake, 6, 6)} <Token symbol={assetByToken(g.token)?.symbol ?? ""} size={16} /></span><span className="num block text-sm text-muted">{short(g.starter)}, {when(g.startedAt)}{same(g.rival, me) && ", for you"}</span></span><Button kind={joining?.id === id ? "primary" : "secondary"} aria-pressed={joining?.id === id} onClick={() => setPicked(id)}>{joining?.id === id ? "Chosen" : "Play"}</Button></li>)}</ul>}
        </Card>
        <MyGames me={me} rows={rows.filter((r) => ids.includes(r.id))} list={own.data} loading={loading} />
        <TopUp a={a} />
      </div>
    </div>
  );
}

function Moves({ value, onChange, disabled }: { value?: number; onChange: (m: number) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Your move" className="grid grid-cols-3 gap-2.5">
      {MOVES.map((name, m) => <button key={name} type="button" role="radio" aria-checked={value === m} disabled={disabled} onClick={() => onChange(m)} className={cx("group grid justify-items-center gap-1 rounded-[22px] border-2 p-2 pb-3.5 transition-colors disabled:opacity-60", value === m ? "border-text bg-yellow text-ink" : "border-transparent bg-raised hover:border-line")}><Image src={ART[m]} alt="" width={220} height={220} className="aspect-square w-full max-w-44 object-contain transition-transform duration-300 group-hover:scale-105" /><span className="text-lg font-bold">{name}</span></button>)}
    </div>
  );
}

/** Reads the finished game and says what happened, in words only this player sees. */
async function tell(x: Flow, id: bigint, me: Address) {
  const g = await x.read<Game>({ ...at, functionName: "game", args: [id] }), starter = same(g.starter, me), got = await x.learn([g.outcome, g.first, g.second], D.pay);
  if (!got) return { note: "The game is over and the winner has been paid. Reveal your values to see who it was." };
  const [o, first, second] = got, r = resultOf(o, starter);
  return { note: story(starter ? first : second, starter ? second : first, r, `${fmt(g.stake, 6, 6)} ${assetByToken(g.token)?.symbol}`, same(g.rival, D.duel)), secret: true, empty: r === "back" };
}

type Foe = "house" | "anyone" | "friend";
function PlayCard({ a, joining, rows, onLeave }: { a: Account; joining?: Row; rows: Row[]; onLeave: () => void }) {
  const f = useFlow(), me = a.address!, [move, setMove] = useState<number>(), [foe, setFoe] = useState<Foe>("house"), [friend, setFriend] = useState(""), [key, setKey] = useState("USDC"), [text, setText] = useState("1"), [made, setMade] = useState<bigint>();
  const t = joining ? assetByToken(joining.g.token)! : ASSETS.find((x) => x.key === key)!, have = a.balances[ASSETS.indexOf(t)], most = foe === "house" ? HOUSE_MAX : MAX_STAKE;
  const v = joining ? joining.g.stake : text ? parseAmount(text) : undefined, who = checkAddress(friend), badWho = addressError(friend, me);
  const bad = amountError(v, have) ?? (!joining && v && v > most ? `Up to ${fmt(most, 6, 0)} ${foe === "house" ? "against the house" : "in one game"}.` : undefined);
  const ready = move !== undefined && v && !bad && (joining || foe !== "friend" || (who && !badWho));
  const go = () => f.run(async (x) => {
    setMade(undefined);
    await x.allow(t.token, D.duel, "Cipher Duel");
    const e = await x.encrypt(D.duel, [BigInt(move!)], "euint8"), [m] = e.handles;
    if (joining) { await x.send("Play game", { ...at, functionName: "play", args: [joining.id, m, e.proof] }); return tell(x, joining.id, me); }
    const house = foe === "house", rc = await x.send(house ? "Play the house" : "Start game", { ...at, functionName: house ? "playHouse" : "start", args: house ? [t.token, v!, m, e.proof] : [t.token, v!, foe === "friend" ? who! : NOBODY, m, e.proof] });
    const log = parseEventLogs({ abi: duelAbi, logs: rc.logs }).find((l) => l.eventName === "Started" || l.eventName === "Played"), id = log && "id" in log.args ? log.args.id : undefined;
    if (house && id) return tell(x, id, me);
    setMade(id);
    return "Your game is open. The result appears under My games as soon as someone plays.";
  });
  const ended = made !== undefined && rows.some((r) => r.id === made && r.g.stage !== OPEN); // played or called off since
  const link = made && !ended && typeof window !== "undefined" ? `${window.location.origin}/duel#${made}` : "";
  return (
    <Card title={joining ? `Play against ${short(joining.g.starter)}` : "Your move"} aside={joining && <Button kind="quiet" disabled={f.busy} onClick={onLeave}>Start my own instead</Button>}>
      <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <Moves value={move} onChange={setMove} disabled={f.busy} />
        {joining ? <p className="num flex items-center gap-3 text-lg"><TokenIcon symbol={t.symbol} size={28} /><span>Each side puts in <span className="whitespace-nowrap font-bold">{fmt(joining.g.stake, 6, 6)} {t.symbol}</span>. The winner takes both.</span></p> : <>
          <Tabs<Foe> label="Who you play" value={foe} onChange={setFoe} items={[["house", "The house"], ["anyone", "Anyone"], ["friend", "A friend"]]} />
          {foe === "friend" && <TextField label="Your friend's wallet" value={friend} onChange={setFriend} error={badWho} placeholder="0x…" hint="Only this wallet can join." />}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <SelectField label="Play for" token={t.symbol} value={key} onChange={setKey} options={ASSET_OPTIONS} />
            <AmountField label="Each side puts in" unit={t.symbol} value={text} onChange={setText} error={bad} hint="The stake is public, the move isn't." />
          </div>
        </>}
        <Button type="submit" busy={f.busy} disabled={!ready} className="min-h-14 text-lg">{move === undefined ? "Pick a move" : `Play ${MOVES[move].toLowerCase()}`}</Button>
        {!ended && <Status state={f.state} />}
        {link && <div className="flex flex-wrap items-center gap-3"><CopyButton kind="secondary" text={link} label="Copy the game's link" done="Link copied" blocked="Your browser blocked copying. Send this page's address and the time you started." /><span className="text-sm text-muted">Send it to whoever should play.</span></div>}
        <p className="text-sm text-muted">{foe === "house" && !joining ? "The house's move is drawn at random on Zama's network while it is encrypted, so nobody knows it before the game is over. If the house can't cover the stake, you get yours back." : "Your move stays encrypted on chain. The other player can't see it, and you can't change it."} Test tokens only.</p>
      </form>
    </Card>
  );
}

const SAY = { won: ["You won", "ok"], lost: ["You lost", "muted"], draw: ["Draw", "muted"], back: ["Given back", "muted"] } as const;
function MyGames({ me, rows, list, loading }: { me: Address; rows: Row[]; list?: readonly bigint[]; loading: boolean }) {
  const f = useFlow(), [many, setMany] = useState(6), shown = rows.slice(0, many);
  const values = useSecrets(shown.flatMap(({ g }) => [g.first, g.second, g.outcome].map((h: Hex, i) => ({ handle: g.stage === OVER || (i === 0 && same(g.starter, me)) ? h : undefined, contract: D.pay }))));
  const off = (id: bigint) => f.run(async (x) => { await x.send("Call off game", { ...at, functionName: "callOff", args: [id] }); return "Called off. Your stake is back in your balance."; });
  return (
    <Card title="My games">
      {loading ? <Skeleton rows={2} /> : !rows.length ? <Empty title="No games yet">Games you start or join appear here.</Empty> : <ul className="divide-y divide-line">{shown.map(({ id, g }, i) => {
        const starter = same(g.starter, me), house = same(g.rival, D.duel), [first, second, o] = [0, 1, 2].map((k) => values[i * 3 + k].value), mine = starter ? first : second, theirs = starter ? second : first, r = o === undefined ? undefined : resultOf(o, starter);
        const against = house ? "the house" : same(g.rival, NOBODY) ? "anyone" : short(starter ? g.rival : g.starter);
        return (
          <li key={String(id)} className="grid gap-2 py-3.5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="num font-bold">#{nth(list, id)} against {against}</p><p className="num text-sm text-muted">{fmt(g.stake, 6, 6)} <Token symbol={assetByToken(g.token)?.symbol ?? ""} size={14} />, {when(g.endedAt || g.startedAt)}</p></div>
              {g.stage === OPEN ? <Badge tone="gold">{starter ? "Waiting" : "Your turn"}</Badge> : g.stage === OFF ? <Badge>Called off</Badge> : r ? <Badge tone={SAY[r][1]}>{SAY[r][0]}</Badge> : <Badge>Result encrypted</Badge>}</div>
            {g.stage === OVER && (mine === undefined || theirs === undefined ? <p className="text-[15px] text-muted">Both moves: <Private /></p> : <p className="flex flex-wrap items-center gap-2 text-[15px]"><span className="text-muted">You played</span> <Move m={mine} /> <span className="text-muted">against</span> <Move m={theirs} /></p>)}
            {g.stage === OPEN && starter && <><p className="flex items-center gap-2 text-[15px]">{mine === undefined ? <span className="text-muted">Your move: <Private /></span> : <><span className="text-muted">Your move:</span> <Move m={mine} /></>}</p><Button kind="secondary" className="justify-self-start" busy={f.busy} onClick={() => off(id)}>Call it off</Button></>}
          </li>
        );
      })}</ul>}
      {rows.length > many && <Button kind="quiet" className="mt-2" onClick={() => setMany(many + 10)}>Show more</Button>}
      <div className="mt-4 empty:hidden"><Status state={f.state} /></div>
    </Card>
  );
}
const Move = ({ m }: { m: bigint }) => <span className="inline-flex items-center gap-1.5 font-bold"><Image src={ART[Number(m)] ?? rock} alt="" width={28} height={28} className="size-7 object-contain" />{MOVES[Number(m)]}</span>;

function TopUp({ a }: { a: Account }) {
  const f = useFlow(), [text, setText] = useState(""), t = ASSETS[0], v = text ? parseAmount(text) : undefined, bad = amountError(v, a.balances[0]);
  const go = () => f.run(async (x) => {
    await x.allow(t.token, D.duel, "Cipher Duel");
    const e = await x.encrypt(D.duel, [v!]), rc = await x.send("Top up the house", { ...at, functionName: "fund", args: [t.token, e.handles[0], e.proof] });
    setText(""); return x.settle(rc, t.token, "Nothing was added: your encrypted balance was too low.");
  });
  return (
    <details className="rounded-card border border-line/60 bg-surface p-5 sm:px-6">
      <summary className="font-semibold">Top up the house</summary>
      <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <p className="text-sm text-muted">The house only has what people gave it. What you add stays there until someone wins it, and nobody can take it out another way.</p>
        <AmountField label="Amount" unit={t.symbol} value={text} onChange={setText} max={a.balances[0]} error={bad} />
        <Button type="submit" kind="secondary" busy={f.busy} disabled={!v || !!bad}>Add to the house</Button>
        <Status state={f.state} />
      </form>
    </details>
  );
}
