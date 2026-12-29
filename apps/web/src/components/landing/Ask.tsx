"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type CSSProperties } from "react";
import { APPS } from "@/lib/apps";
import { checkAddress } from "@/lib/format";
import { Seen } from "./Motion";

const slide = (x: string, d = "0ms") => ({ "--x": x, "--y": "0", "--d": d }) as CSSProperties;
/** The closing scene. The box is real: it opens the Passport page with this address filled in. */
export function Ask() {
  const router = useRouter();
  const [who, setWho] = useState(""), [tried, setTried] = useState(false), [opening, open] = useTransition();
  const ok = checkAddress(who), bad = tried && !ok;
  return (
    <section data-tone="light" className="relative z-30 overflow-clip bg-bg pb-16 pt-24 sm:pb-24" aria-labelledby="ask">
      <Seen amount={0.35}>
        <div className="grid items-center gap-x-[4vw] gap-y-6 lg:grid-cols-[auto_minmax(0,1fr)]">
          <h2 id="ask" className="px-5 text-[clamp(44px,6.2vw,104px)] leading-[0.98] sm:px-10"><span className="thin block">Ask someone</span><span className="block font-extrabold">for a yes</span></h2>
          <span aria-hidden className="enter relative -mr-10 ml-[14vw] block h-[clamp(64px,9.4vw,150px)] overflow-hidden rounded-full lg:ml-0" style={slide("60vw")}><Image src={APPS.passport.art} alt="" fill sizes="70vw" className="object-cover object-[50%_35%]" /></span>
        </div>
        <div className="mt-[clamp(20px,3vw,48px)] grid items-center gap-x-[4vw] gap-y-8 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)]">
          <span aria-hidden className="enter relative -ml-10 mr-[22vw] block h-[clamp(64px,9.4vw,150px)] overflow-hidden rounded-full lg:mr-0" style={slide("-60vw", "120ms")}><Image src={APPS.loans.art} alt="" fill sizes="50vw" className="object-cover object-[50%_35%]" /></span>
          <form noValidate className="px-5 sm:px-10 lg:pl-0" onSubmit={(e) => { e.preventDefault(); setTried(true); if (ok && !opening) open(() => router.push(`/passport?ask=${ok}`)); }}>
            <label htmlFor="who" className="pl-1 text-lg font-semibold">Their wallet address</label>
            <div className="mt-3 flex flex-wrap items-center gap-3 sm:flex-nowrap">
              <input id="who" value={who} onFocus={() => router.prefetch("/passport")} onChange={(e) => { setWho(e.target.value); setTried(false); }} placeholder="0x…" autoComplete="off" spellCheck={false} aria-invalid={bad || undefined} aria-describedby="who-h" className="num min-h-16 w-full min-w-0 rounded-full border border-line bg-surface px-7 text-lg placeholder:text-muted aria-invalid:border-bad" />
              <button type="submit" aria-disabled={opening} className="min-h-16 min-w-40 shrink-0 rounded-full bg-primary px-9 text-lg font-bold text-on-primary hover:bg-primary/85 aria-disabled:opacity-70 max-sm:w-full">{opening ? "Opening…" : "Ask"}</button>
            </div>
            <p id="who-h" aria-live="polite" className={`mt-3 pl-1 text-[15px] ${bad ? "font-semibold text-bad" : "text-muted"}`}>{bad ? "That isn't a wallet address. It starts with 0x and has 42 characters." : opening ? "Opening Capital Passport. This can take a while on a slow connection." : "Opens Capital Passport. You pick the question, and they decide whether to answer."}</p>
          </form>
        </div>
        <div className="mt-16 flex flex-wrap items-center gap-3 px-5 sm:px-10">
          <p className="mr-4 text-xl font-semibold">New here?</p>
          <Link href="/faucet" className="inline-flex min-h-13 items-center rounded-full bg-primary px-7 text-lg font-bold text-on-primary hover:bg-primary/85">Get free test tokens</Link>
          <Link href="/docs" className="inline-flex min-h-13 items-center rounded-full border border-text/25 px-7 text-lg font-semibold hover:border-text">Read how it works</Link>
        </div>
      </Seen>
    </section>
  );
}
