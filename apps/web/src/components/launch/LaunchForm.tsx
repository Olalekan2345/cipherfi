"use client";
import { useRef, useState } from "react";
import { parseEventLogs, toHex } from "viem";
import { launchAbi } from "@/generated/abis";
import { Button, Card, Note, Row, SelectField, Status, TextField } from "@/components/ui";
import { ASSETS, D } from "@/lib/contracts";
import { famous, nameError, pictureUrl, symbolError } from "@/lib/coins";
import { useFlow } from "@/lib/flow";
import { ASSET_OPTIONS } from "@/lib/form";
import { CoinPicture } from "./CoinPicture";
import { shrink } from "./picture";

const LENGTHS: [string, string][] = [["300", "5 minutes"], ["900", "15 minutes"], ["3600", "1 hour"], ["86400", "1 day"], ["259200", "3 days"], ["604800", "7 days"]];
const SHARES: [string, string][] = [["0", "Nothing"], ["200", "2%"], ["500", "5%"], ["1000", "10%"]];
const LEAST: [string, string][] = [["3", "3 people"], ["5", "5 people"], ["10", "10 people"], ["2", "2 people"], ["1", "1 person"]];
const MAX_SUPPLY = 1_000_000_000_000;

export function LaunchForm() {
  const f = useFlow(), file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(""), [symbol, setSymbol] = useState(""), [pic, setPic] = useState<Uint8Array>(), [picError, setPicError] = useState<string>();
  const [supply, setSupply] = useState("1,000,000"), [share, setShare] = useState("0"), [least, setLeast] = useState("3"), [length, setLength] = useState("900"), [money, setMoney] = useState("USDC");
  const whole = /^[\d,\s]+$/.test(supply) ? Number(supply.replace(/[,\s]/g, "")) : NaN, badSupply = whole >= 1_000 && whole <= MAX_SUPPLY ? undefined : "A whole number from 1,000 to 1 trillion.";
  const url = pic && pictureUrl(toHex(pic)), known = famous(name, symbol), badName = nameError(name), badSymbol = symbolError(symbol), pay = ASSETS.find((a) => a.key === money)!;
  const ready = name && symbol && !badName && !badSymbol && !badSupply && !known;
  const choose = async (x?: File) => { if (!x) return; setPicError(undefined); try { setPic(await shrink(x)); } catch (e) { setPic(undefined); setPicError((e as Error).message); } };
  const go = () => f.run(async (x) => {
    const plan = { name, symbol, picture: pic ? toHex(pic) : "0x" as const, money: pay.token, supply: BigInt(whole) * 1_000_000n, share: Number(share), minBuyers: Number(least), length: Number(length) };
    const rc = await x.send(`Launch token ${symbol}`, { address: D.launch, abi: launchAbi, functionName: "launch", args: [plan] });
    const made = parseEventLogs({ abi: launchAbi, eventName: "Launched", logs: rc.logs })[0];
    if (made) window.location.hash = String(made.args.id);
    return "Launched.";
  });
  const part = badSupply ? 0 : whole * (1 - Number(share) / 10_000) / 2, n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card title="Launch a token">
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <div className="flex flex-wrap items-center gap-5">
            <CoinPicture face={{ name, symbol: symbol || "?", picture: url }} size={96} />
            <div className="grid gap-1.5">
              <span className="flex flex-wrap gap-2"><Button kind="secondary" onClick={() => file.current?.click()}>{pic ? "Change picture" : "Add a picture"}</Button>{pic && <Button kind="quiet" onClick={() => setPic(undefined)}>Remove</Button>}</span>
              <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-label="Picture file" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
              <p className={picError ? "text-[13px] font-semibold text-bad" : "max-w-[44ch] text-[13px] text-muted"}>{picError ?? "Optional. It is made small on your device and stored on BNB testnet, so everyone can see it and nobody can change it."}</p>
            </div>
          </div>
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <TextField label="Name" value={name} onChange={setName} error={badName} placeholder="Sleepy Cat" />
            <TextField label="Symbol" value={symbol} onChange={(v) => setSymbol(v.toUpperCase())} error={badSymbol} placeholder="NAP" />
            <TextField label="How many will ever exist" value={supply} onChange={setSupply} error={badSupply} hint="Nobody can make more later, not even you." />
            <SelectField label="You keep" value={share} onChange={setShare} options={SHARES} hint="Buyers see this number." />
            <SelectField label="People pay with" token={pay.symbol} value={money} onChange={setMoney} options={ASSET_OPTIONS} />
            <SelectField label="The launch lasts" value={length} onChange={setLength} options={LENGTHS} />
            <SelectField label="It needs at least" value={least} onChange={setLeast} options={LEAST} hint="With fewer buyers, everyone gets their money back." />
          </div>
          {known && <Note tone="warn">That is the name of a well-known token, and people could take yours for the real one. Pick another name.</Note>}
          {Number(least) < 3 && <Note tone="warn">{least === "1" ? "With one buyer, the total at the end is exactly what that person paid." : "With two buyers, each can work out what the other paid."} Three or more keep amounts private.</Note>}
          <Button type="submit" busy={f.busy} disabled={!ready}>Launch {symbol || "token"}</Button>
          <Status state={f.state} />
        </form>
      </Card>
      <Card title="What happens">
        <div className="divide-y divide-line">
          <Row label="Split between buyers"><span className="num">{n(part)}</span></Row>
          <Row label="Kept in the pool for trading"><span className="num">{n(part)}</span></Row>
          <Row label="Yours"><span className="num">{badSupply ? "0" : n(whole * Number(share) / 10_000)}</span></Row>
        </div>
        <ol className="mt-4 grid list-decimal gap-2.5 pl-5 text-[15px] text-muted">
          <li>People put in hidden amounts until the time is up. They can take them back until then.</li>
          <li>Only the total is opened. Everyone gets the same price, so being first earns nothing.</li>
          <li>All the money goes into the pool and trading starts at that price. Nobody can take it out, and you get 1% of each trade.</li>
        </ol>
      </Card>
    </div>
  );
}
