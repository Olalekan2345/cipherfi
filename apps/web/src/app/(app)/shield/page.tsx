"use client";
import { useState } from "react";
import { formatUnits, parseEventLogs, type Address, type Hex } from "viem";
import { useConnection, useWalletClient } from "wagmi";
import { erc20Abi, tokenAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { AmountField, Button, Card, Note, Private, Row, SelectField, Status, Tabs } from "@/components/ui";
import { Token, TokenIcon } from "@/components/Token";
import { ASSETS, type Asset } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow, type Flow } from "@/lib/flow";
import { fmt, parseAmount } from "@/lib/format";
import { addMove, inspect, moves } from "@/lib/linkage";
import { PrivacyCheck } from "@/components/PrivacyCheck";
import { useNow } from "@/components/useNow";

const MODES: [Mode, string][] = [["encrypt", "Encrypt"], ["decrypt", "Decrypt"]];
type Mode = "encrypt" | "decrypt";
type Account = ReturnType<typeof useAccount>;

export default function ShieldPage() {
  return <Page app="shield"><Gate app="shield"><Body /></Gate></Page>;
}
function Body() {
  const a = useAccount();
  const [mode, setMode] = useState<Mode>("encrypt");
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card><Tabs label="Direction" value={mode} onChange={setMode} items={MODES} /><div className="mt-5">{mode === "encrypt" ? <Encrypt a={a} /> : <Decrypt a={a} />}</div></Card>
      <div className="grid content-start gap-5">
        <Card title="Your assets"><div className="divide-y divide-line">{ASSETS.map((x, i) => <div key={x.key} className="grid gap-1 py-3 first:pt-0 last:pb-0"><div className="flex items-center justify-between gap-3"><span className="flex items-center gap-3"><TokenIcon symbol={x.symbol} size={40} /><span><span className="font-bold">{x.symbol}</span><span className="block text-[13px] text-muted">{x.note}</span></span></span><WatchToken asset={x} /></div><Row label="Public"><span className="num">{a.publicBalances ? fmt(a.publicBalances[i], x.publicDecimals, 4) : "…"} <Token symbol={x.publicSymbol} /></span></Row><Row label="Encrypted"><Private value={a.balances[i]} unit={x.symbol} loading={a.decrypting} /></Row></div>)}</div></Card>
        <Note>{mode === "encrypt" ? "This step is public: anyone can see the amount you encrypt. What you do with it afterwards stays hidden." : "Decrypting makes that amount public again. Use a different amount, at a different time, from what you encrypted to avoid an obvious link."}</Note>
      </div>
    </div>
  );
}
function WatchToken({ asset }: { asset: Asset }) {
  const { data: w } = useWalletClient();
  return <Button kind="quiet" onClick={() => void w?.watchAsset({ type: "ERC20", options: { address: asset.token, decimals: 6, symbol: asset.symbol } }).catch(() => {})}>Add to wallet</Button>;
}

function Encrypt({ a }: { a: Account }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const f = useFlow(), now = useNow();
  const rows = ASSETS.map((x, i) => {
    const text = amounts[x.key] ?? "", v = text ? parseAmount(text, x.publicDecimals) : undefined, have = a.publicBalances?.[i];
    const dust = v && x.publicDecimals > 6 && v % 10n ** BigInt(x.publicDecimals - 6) !== 0n;
    return { x, text, v, have, error: v === null ? "Enter a positive amount." : dust ? "Use at most 6 decimals." : v && have !== undefined && v > have ? "More than you have." : undefined };
  });
  const picked = rows.filter((r) => r.v), bad = rows.some((r) => r.error), past = picked.length ? moves(a.address) : [];
  const go = () => f.run(async (x) => {
    for (const { x: t, v } of picked) { await encryptOne(x, t, v!); addMove(x.address, { key: t.key, way: "in", amount: String(six(t, v!)) }); }
    setAmounts({});
    return `${picked.map((p) => p.x.symbol).join(", ")} received. The balance is now encrypted on chain.`;
  });
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      {rows.map((r) => <AmountField key={r.x.key} label={<span className="flex items-center gap-1.5"><Token symbol={r.x.publicSymbol} /> to <Token symbol={r.x.symbol} /></span>} hint={r.v ? `You get ${fmt(r.v, r.x.publicDecimals, 6)} ${r.x.symbol}.` : r.have === undefined ? undefined : `You have ${fmt(r.have, r.x.publicDecimals, 4)} ${r.x.publicSymbol}.`} unit={r.x.publicSymbol} decimals={r.x.publicDecimals} value={r.text} max={r.have} error={r.error} onChange={(t) => setAmounts((s) => ({ ...s, [r.x.key]: t }))} />)}
      {!bad && <PrivacyCheck checks={picked.map((r) => ({ id: r.x.key, symbol: r.x.symbol, found: inspect({ key: r.x.key, symbol: r.x.symbol, way: "in", amount: six(r.x, r.v!) }, past, now), use: (v) => setAmounts((s) => ({ ...s, [r.x.key]: plain(v) })) }))} />}
      <p className="text-[13px] text-muted">Fill in one or several. Your wallet asks twice for each: approve, then encrypt. If one fails, the earlier ones stay done.</p>
      <Button type="submit" busy={f.busy} disabled={!picked.length || bad}>{picked.length > 1 ? `Encrypt ${picked.length} assets` : picked.length ? `Encrypt to ${picked[0].x.symbol}` : "Encrypt"}</Button>
      <Status state={f.state} />
    </form>
  );
}
/** In 6 decimals, which is what the encrypted tokens use. */
const six = (t: Asset, v: bigint) => v / 10n ** BigInt(t.publicDecimals - 6);
const plain = (v: bigint) => formatUnits(v, 6);
async function encryptOne(x: Flow, t: Asset, v: bigint) {
  const ok = await x.read<bigint>({ address: t.underlying, abi: erc20Abi, functionName: "allowance", args: [x.address, t.token] });
  if (ok < v) await x.send(`Approve ${t.publicSymbol}`, { address: t.underlying, abi: erc20Abi, functionName: "approve", args: [t.token, v] });
  await x.send(`Encrypt ${t.publicSymbol}`, { address: t.token, abi: tokenAbi, functionName: "wrap", args: [x.address, v] });
}

type Pending = { token: Address; id: Hex };
const pkey = (a?: string) => `cipherfi.unshield.${a?.toLowerCase()}`;
const pending = (a?: string): Pending[] => { try { return a ? JSON.parse(localStorage.getItem(pkey(a)) ?? "[]") : []; } catch { return []; } };
const store = (a: string, p: Pending[]) => { try { localStorage.setItem(pkey(a), JSON.stringify(p)); } catch { /* blocked */ } };

function Decrypt({ a }: { a: Account }) {
  const { address } = useConnection();
  const [key, setKey] = useState("USDC");
  const [text, setText] = useState("");
  const f = useFlow(), now = useNow();
  const i = ASSETS.findIndex((x) => x.key === key), t = ASSETS[i], have = a.balances[i];
  const v = text ? parseAmount(text) : undefined;
  const error = v === null ? "Enter a positive amount with up to 6 decimals." : v && have !== undefined && v > have ? "More than you have." : undefined;
  const waiting = pending(address);

  const finish = async (x: Flow, p: Pending) => {
    const waitingStill = async () => BigInt(await x.read<Address>({ address: p.token, abi: tokenAbi, functionName: "unwrapRequester", args: [p.id] })) !== 0n;
    if (await waitingStill()) {
      const r = await x.openPublic(p.id);
      // Anyone may complete this step, and a public relayer often does so for cUSDC. The proof fixes the amount and the recipient.
      if (await waitingStill()) try {
        await x.send("Release public tokens", { address: p.token, abi: tokenAbi, functionName: "finalizeUnwrap", args: [p.id, r.value, r.proof] });
      } catch (e) { if (await waitingStill()) throw e; }
      store(x.address, pending(x.address).filter((q) => q.id !== p.id));
      const key = ASSETS.find((q) => q.token.toLowerCase() === p.token.toLowerCase())?.key;
      if (r.value && key) addMove(x.address, { key, way: "out", amount: String(r.value) }); // public now
      return r.value === 0n ? { note: "Nothing was decrypted: the amount was more than your encrypted balance.", empty: true } : `${fmt(r.value, 6, 6)} returned to your public balance.`;
    }
    store(x.address, pending(x.address).filter((q) => q.id !== p.id));
    return "That request was already completed.";
  };
  const go = () => f.run(async (x) => {
    const e = await x.encrypt(t.token, [v!]);
    const rc = await x.send(`Request to decrypt ${t.symbol}`, { address: t.token, abi: tokenAbi, functionName: "unwrap", args: [x.address, x.address, e.handles[0], e.proof] });
    const log = parseEventLogs({ abi: tokenAbi, eventName: "UnwrapRequested", logs: rc.logs })[0];
    if (!log) throw new Error("The request wasn't found in the transaction.");
    const p = { token: t.token, id: log.args.unwrapRequestId as Hex };
    store(x.address, [...pending(x.address), p]);
    setText("");
    return finish(x, p);
  });
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      {waiting.length > 0 && !f.busy && <Note tone="warn"><p>An earlier decryption still needs its second step.</p><Button kind="secondary" className="mt-2" onClick={() => f.run((x) => finish(x, waiting[0]))}>Finish it</Button></Note>}
      <SelectField label="Convert" token={t.symbol} value={key} onChange={(k) => { setKey(k); setText(""); }} options={ASSETS.map((x) => [x.key, `${x.symbol} to ${x.publicSymbol}`])} />
      <AmountField label="Amount" unit={t.symbol} value={text} onChange={setText} max={have} error={error} hint={v ? `You get back ${fmt(v, 6, 6)} ${t.publicSymbol}.` : have === undefined ? "Reveal your values to see your balance." : `You have ${fmt(have, 6, 6)} ${t.symbol}.`} />
      {v && !error && <PrivacyCheck checks={[{ id: t.key, symbol: t.symbol, found: inspect({ key: t.key, symbol: t.symbol, way: "out", amount: v, have }, moves(address), now), use: (x) => setText(plain(x)) }]} />}
      <p className="text-[13px] text-muted">Two transactions: a request, then a release once Zama has signed the amount.</p>
      <Button type="submit" busy={f.busy} disabled={!v || !!error}>{`Decrypt to ${t.publicSymbol}`}</Button>
      <Status state={f.state} />
    </form>
  );
}
