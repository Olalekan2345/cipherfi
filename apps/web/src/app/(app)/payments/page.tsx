"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { keccak256, parseEventLogs, toHex } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { payAbi, tokenAbi } from "@/generated/abis";
import { Gate, Page } from "@/components/Shell";
import { CopyButton } from "@/components/CopyButton";
import { usePrivacy, useSecrets } from "@/components/Privacy";
import { AmountField, Badge, Button, Card, Empty, Note, Private, SelectField, Status, Tabs, TextField } from "@/components/ui";
import { useNow } from "@/components/useNow";
import { CHAIN_ID } from "@/lib/config";
import { ASSETS, D, assetByToken } from "@/lib/contracts";
import { useAccount } from "@/lib/data";
import { useFlow } from "@/lib/flow";
import { checkAddress, parseAmount, short, when } from "@/lib/format";
import { nth, tag } from "@/lib/numbers";

type View = "send" | "request" | "escrow" | "proof";
const OPTS = ASSETS.map((x) => [x.key, x.symbol] as [string, string]);
const amountError = (v: bigint | null | undefined, have?: bigint) => v === null ? "Enter a positive amount with up to 6 decimals." : v && have !== undefined && v > have ? "More than you have." : undefined;
const addrError = (t: string) => (t && !checkAddress(t) ? "That isn't a wallet address." : undefined);

export default function Payments() {
  return <Page app="payments"><Gate app="payments"><Suspense><Body /></Suspense></Gate></Page>;
}
function Body() {
  const q = useSearchParams();
  const [view, setView] = useState<View>("send");
  return (
    <>
      <Tabs<View> label="Payment type" value={view} onChange={setView} items={[["send", "Send"], ["request", "Invoices"], ["escrow", "Escrow"], ["proof", "Check a proof"]]} />
      {view === "send" && <Send to={q.get("to") ?? ""} />}{view === "request" && <Invoices />}{view === "escrow" && <Escrows />}{view === "proof" && <CheckProof handle={q.get("proof") ?? ""} />}
    </>
  );
}

function Send({ to }: { to: string }) {
  const a = useAccount();
  const [key, setKey] = useState("USDC");
  const [rows, setRows] = useState([{ to, amount: "" }]);
  const f = useFlow();
  const i = ASSETS.findIndex((x) => x.key === key), t = ASSETS[i], have = a.balances[i];
  const parsed = rows.map((r) => ({ w: checkAddress(r.to), v: r.amount ? parseAmount(r.amount) : undefined }));
  const total = parsed.reduce((s, p) => s + (p.v ?? 0n), 0n), over = have !== undefined && total > have;
  const set = (k: number, p: Partial<(typeof rows)[number]>) => setRows((s) => s.map((r, j) => (j === k ? { ...r, ...p } : r)));
  const go = () => f.run(async (x) => {
    const values = parsed.map((p) => p.v!);
    if (values.length === 1) {
      const e = await x.encrypt(t.token, values);
      const rc = await x.send(`Send ${t.symbol}`, { address: t.token, abi: tokenAbi, functionName: "confidentialTransfer", args: [parsed[0].w, e.handles[0], e.proof] });
      setRows([{ to: "", amount: "" }]);
      return x.settle(rc, t.token, "Nothing moved: your encrypted balance was too low.");
    }
    await x.allow(t.token, D.pay, "Cipher Pay");
    const e = await x.encrypt(D.pay, values);
    await x.send(`Send ${t.symbol} to ${values.length} people`, { address: D.pay, abi: payAbi, functionName: "batchPay", args: [t.token, parsed.map((p) => p.w), e.handles, e.proof] });
    setRows([{ to: "", amount: "" }]);
    return "Confirmed. Any payment larger than your remaining balance moved nothing; check your balance to be sure.";
  });
  const link = a.address && typeof window !== "undefined" ? `${window.location.origin}/payments?to=${a.address}` : "";
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card title="Send">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <SelectField label="Asset" token={ASSETS.find((z) => z.key === key)!.symbol} value={key} onChange={setKey} options={OPTS} />
          {rows.map((r, k) => (
            <fieldset key={k} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2"><legend className="px-1 text-[13px] text-muted">Recipient {k + 1}</legend>
              <TextField label="Wallet address" value={r.to} onChange={(v) => set(k, { to: v })} placeholder="0x…" error={addrError(r.to)} />
              <AmountField label="Amount" unit={t.symbol} value={r.amount} onChange={(v) => set(k, { amount: v })} max={rows.length === 1 ? have : undefined} error={amountError(parsed[k].v)} />
              {rows.length > 1 && <Button kind="quiet" className="justify-self-start" onClick={() => setRows((s) => s.filter((_, j) => j !== k))}>Remove</Button>}
            </fieldset>
          ))}
          {rows.length < 8 && <Button kind="quiet" className="justify-self-start" onClick={() => setRows((s) => [...s, { to: "", amount: "" }])}>Add another recipient</Button>}
          {over && <p role="alert" className="text-sm text-bad">The total is more than you have.</p>}
          <Button type="submit" busy={f.busy} disabled={over || parsed.some((p) => !p.w || !p.v)}>{rows.length > 1 ? `Send to ${rows.length} people` : "Send"}</Button>
          <Status state={f.state} />
        </form>
      </Card>
      <Card title="Get paid">
        {link && <><div className="w-fit rounded-lg bg-white p-3"><QRCodeSVG value={link} size={148} bgColor="#f5f6f7" fgColor="#101114" title="QR code of your payment link" /></div><p className="mt-3 text-sm text-muted">Your payment link. It holds only your address, never an amount.</p><CopyButton text={link} label="Copy link" done="Link copied" blocked="Your browser blocked copying. Scan the code instead." kind="secondary" className="mt-3" /></>}
      </Card>
    </div>
  );
}

function Invoices() {
  const a = useAccount(), f = useFlow();
  const [who, setWho] = useState(""), [text, setText] = useState(""), [key, setKey] = useState("USDC"), [memo, setMemo] = useState("");
  const w = checkAddress(who), v = text ? parseAmount(text) : undefined;
  const ids = useReadContract({ address: D.pay, abi: payAbi, functionName: "invoicesOf", args: [a.address!], chainId: CHAIN_ID, query: { enabled: !!a.address, refetchInterval: 15_000 } });
  const recent = (ids.data ?? []).slice(-20).reverse();
  const list = useReadContracts({ allowFailure: false, contracts: recent.map((id) => ({ address: D.pay, abi: payAbi, functionName: "invoice", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: recent.length > 0, refetchInterval: 15_000 } });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card title="Invoices">{!list.data?.length ? <Empty title={ids.isLoading || list.isLoading ? "Loading" : "No invoices yet"}>Invoices you send and receive appear here.</Empty> : <ul className="divide-y divide-line">{list.data.map((x, i) => <Invoice key={String(recent[i])} id={recent[i]} n={nth(ids.data, recent[i])} x={x} me={a.address!} />)}</ul>}</Card>
      <Card title="New invoice">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => {
          const t = ASSETS.find((z) => z.key === key)!;
          const enc = await x.encrypt(D.pay, [v!]);
          await x.send("Create invoice", { address: D.pay, abi: payAbi, functionName: "createInvoice", args: [w, t.token, 0, keccak256(toHex(memo)), enc.handles[0], enc.proof] });
          setText(""); return "Invoice sent. Only you and the payer can read the amount.";
        }); }}>
          <TextField label="Who should pay" value={who} onChange={setWho} placeholder="0x…" error={addrError(who)} />
          <SelectField label="Asset" token={ASSETS.find((z) => z.key === key)!.symbol} value={key} onChange={setKey} options={OPTS} />
          <AmountField label="Amount" unit={ASSETS.find((z) => z.key === key)!.symbol} value={text} onChange={setText} error={amountError(v)} />
          <TextField label="Reference (optional)" value={memo} onChange={setMemo} hint="Only a fingerprint is stored on chain. Send the text to the payer yourself." />
          <Button type="submit" busy={f.busy} disabled={!w || !v}>Send invoice</Button><Status state={f.state} />
        </form>
      </Card>
    </div>
  );
}
type InvoiceData = { payee: `0x${string}`; payer: `0x${string}`; token: `0x${string}`; createdAt: number; cancelled: boolean; attempted: boolean; amount: `0x${string}`; paid: `0x${string}`; settled: `0x${string}` };
function Invoice({ id, n, x, me }: { id: bigint; n: number | undefined; x: InvoiceData; me: string }) {
  const f = useFlow();
  const [viewer, setViewer] = useState(""), [least, setLeast] = useState(""), [proof, setProof] = useState("");
  const iPay = x.payer.toLowerCase() === me.toLowerCase(), t = assetByToken(x.token);
  const [amount, settled] = useSecrets([{ handle: x.amount, contract: D.pay }, { handle: x.attempted ? x.settled : undefined, contract: D.pay }]);
  const w = checkAddress(viewer), lv = least ? parseAmount(least) : 0n;
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold"><Private value={amount.value} unit={t?.symbol} /></p><p className="num text-sm text-muted">{tag(n)}{iPay ? `from ${short(x.payee)}` : `to ${short(x.payer)}`}, {when(x.createdAt)}</p></div>
        {x.cancelled ? <Badge>Cancelled</Badge> : !x.attempted ? <Badge tone="gold">Unpaid</Badge> : settled.value === undefined ? <Badge>Payment sent, result encrypted</Badge> : settled.value ? <Badge tone="ok">Paid in full</Badge> : <Badge tone="gold">Not covered yet</Badge>}</div>
      <div className="flex flex-wrap gap-2">
        {iPay && !x.cancelled && settled.value !== 1n && <Button busy={f.busy} onClick={() => f.run(async (y) => { await y.allow(x.token, D.pay, "Cipher Pay"); const rc = await y.send("Pay invoice", { address: D.pay, abi: payAbi, functionName: "payInvoice", args: [id] }); return y.settle(rc, x.token, "Nothing moved: it was already paid, or your encrypted balance was too low."); })}>Pay</Button>}
        {!iPay && !x.cancelled && !x.attempted && <Button kind="secondary" busy={f.busy} onClick={() => f.run(async (y) => { await y.send("Cancel invoice", { address: D.pay, abi: payAbi, functionName: "cancelInvoice", args: [id] }); return "Cancelled."; })}>Cancel</Button>}
      </div>
      {x.attempted && <details className="text-sm"><summary className="min-h-10 py-2 text-muted">Prove this payment to someone</summary><form className="mt-2 grid gap-3" onSubmit={(e) => { e.preventDefault(); void f.run(async (y) => {
        const rc = await y.send("Grant proof of payment", { address: D.pay, abi: payAbi, functionName: "grantProof", args: [id, w, lv ?? 0n] });
        const log = parseEventLogs({ abi: payAbi, eventName: "ProofGranted", logs: rc.logs })[0];
        setProof(`${window.location.origin}/payments?proof=${log.args.result}`);
        return "Granted. Send them the link below. They learn yes or no, not the amount.";
      }); }}><TextField label="Their wallet address" value={viewer} onChange={setViewer} placeholder="0x…" error={addrError(viewer)} /><AmountField label="Paid at least (optional)" unit={t?.symbol ?? ""} value={least} onChange={setLeast} hint="Leave empty to prove it was paid in full. A minimum you enter is public." error={lv === null ? "Enter a positive amount." : undefined} /><Button type="submit" kind="secondary" disabled={!w || lv === null || f.busy}>Grant proof</Button></form>{proof && <CopyButton text={proof} label="Copy proof link" done="Link copied" blocked="Your browser blocked copying. Allow it for this site and try again." kind="secondary" className="mt-3" />}</details>}
      <Status state={f.state} />
    </li>
  );
}

function Escrows() {
  const a = useAccount(), f = useFlow(), now = useNow();
  const [who, setWho] = useState(""), [arb, setArb] = useState(""), [text, setText] = useState(""), [key, setKey] = useState("USDC"), [days, setDays] = useState("7");
  const i = ASSETS.findIndex((z) => z.key === key), v = text ? parseAmount(text) : undefined, w = checkAddress(who), err = amountError(v, a.balances[i]);
  const ids = useReadContract({ address: D.pay, abi: payAbi, functionName: "escrowsOf", args: [a.address!], chainId: CHAIN_ID, query: { enabled: !!a.address, refetchInterval: 15_000 } });
  const recent = (ids.data ?? []).slice(-20).reverse();
  const list = useReadContracts({ allowFailure: false, contracts: recent.map((id) => ({ address: D.pay, abi: payAbi, functionName: "escrow", args: [id], chainId: CHAIN_ID }) as const), query: { enabled: recent.length > 0, refetchInterval: 15_000 } });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card title="Escrows">{!list.data?.length ? <Empty title={ids.isLoading || list.isLoading ? "Loading" : "No escrows yet"}>Money waits in the contract until it is released or refunded.</Empty> : <ul className="divide-y divide-line">{list.data.map((x, k) => <Escrow key={String(recent[k])} id={recent[k]} n={nth(ids.data, recent[k])} x={x} me={a.address!.toLowerCase()} now={now} />)}</ul>}</Card>
      <Card title="New escrow">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void f.run(async (x) => {
          const t = ASSETS[i]; await x.allow(t.token, D.pay, "Cipher Pay");
          const enc = await x.encrypt(D.pay, [v!]);
          const rc = await x.send("Fund escrow", { address: D.pay, abi: payAbi, functionName: "createEscrow", args: [w, checkAddress(arb) ?? "0x0000000000000000000000000000000000000000", t.token, Math.floor(Date.now() / 1000) + Number(days) * 86400, enc.handles[0], enc.proof] });
          setText(""); return x.settle(rc, t.token, "The escrow exists but holds nothing: your encrypted balance was too low.");
        }); }}>
          <TextField label="Pay to" value={who} onChange={setWho} placeholder="0x…" error={addrError(who)} />
          <SelectField label="Asset" token={ASSETS.find((z) => z.key === key)!.symbol} value={key} onChange={setKey} options={OPTS} />
          <AmountField label="Amount" unit={ASSETS[i].symbol} value={text} onChange={setText} max={a.balances[i]} error={err} />
          <SelectField label="You can take it back after" value={days} onChange={setDays} options={[["1", "1 day"], ["7", "7 days"], ["30", "30 days"]]} />
          <TextField label="Referee (optional)" value={arb} onChange={setArb} placeholder="0x…" error={addrError(arb)} hint="Can release or refund at any time. Can't read the amount." />
          <Button type="submit" busy={f.busy} disabled={!w || !v || !!err || !!addrError(arb)}>Fund escrow</Button><Status state={f.state} />
        </form>
      </Card>
    </div>
  );
}
type EscrowData = { payer: string; payee: string; arbiter: string; token: string; expiresAt: number; state: number; amount: `0x${string}` };
function Escrow({ id, n, x, me, now }: { id: bigint; n: number | undefined; x: EscrowData; me: string; now: number }) {
  const f = useFlow();
  const payer = x.payer.toLowerCase() === me, payee = x.payee.toLowerCase() === me, ref = x.arbiter.toLowerCase() === me;
  const [s] = useSecrets([{ handle: ref ? undefined : x.amount, contract: D.pay }]);
  const act = (fn: "release" | "refund", done: string) => f.run(async (y) => { await y.send(fn === "release" ? "Release escrow" : "Refund escrow", { address: D.pay, abi: payAbi, functionName: fn, args: [id] }); return done; });
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold"><Private value={s.value} unit={assetByToken(x.token)?.symbol} loading={ref ? false : undefined} /></p><p className="num text-sm text-muted">{tag(n)}{short(x.payer)} to {short(x.payee)}{x.state === 1 && `, refundable from ${when(x.expiresAt)}`}</p></div><Badge tone={x.state === 1 ? "gold" : x.state === 2 ? "ok" : "muted"}>{["", "Held", "Released", "Refunded"][x.state]}</Badge></div>
      {x.state === 1 && <div className="flex flex-wrap gap-2">{(payer || ref) && <Button busy={f.busy} onClick={() => act("release", "Released to the payee.")}>Release</Button>}{(payee || ref || (payer && now >= x.expiresAt)) && <Button kind="secondary" disabled={f.busy} onClick={() => act("refund", "Returned to the payer.")}>Refund</Button>}</div>}
      <Status state={f.state} />
    </li>
  );
}

function CheckProof({ handle }: { handle: string }) {
  const [text, setText] = useState(handle);
  const [asked, setAsked] = useState(false);
  const { reveal, visible } = usePrivacy();
  const h = text.trim().match(/0x[0-9a-fA-F]{64}$/)?.[0] as `0x${string}` | undefined;
  const [s] = useSecrets([{ handle: asked ? h : undefined, contract: D.pay }]);
  return (
    <Card title="Check a proof of payment" className="max-w-xl">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setAsked(true); void reveal(); }}>
        <TextField label="Proof link or code" value={text} onChange={(v) => { setText(v); setAsked(false); }} error={text && !h ? "Paste the whole link." : undefined} hint="Only the wallet it was granted to can read it." />
        <Button type="submit" busy={asked && s.loading} disabled={!h}>Read the answer</Button>
        <div aria-live="polite">{asked && visible && s.value !== undefined && <p className={s.value ? "font-bold text-ok" : "font-semibold text-bad"}>{s.value ? "Yes. The payment condition was met." : "No. The payment condition was not met."}</p>}{asked && s.failed && <Note tone="warn">This wallet can&apos;t read that proof. Connect the wallet it was granted to.</Note>}</div>
      </form>
    </Card>
  );
}
