import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Lock, MessageCircleQuestionMark, FlaskConical } from "lucide-react";
import { BnbCoin } from "@/components/BnbCoin";
import { Decode } from "@/components/Decode";
import { cx } from "@/lib/cx";
import { APPS } from "@/lib/apps";
import { Track } from "./Motion";
import s from "./landing.module.css";

type Look = "wide" | "side" | "full";
function ServiceCard({ name, art, look, eager }: { name: string; art: StaticImageData; look: Look; eager?: boolean }) {
  return (
    <div className={cx(s.card, s[look])}>
      <div className={s.art}><Image src={art} alt="" fill sizes="440px" className="object-cover" priority={eager} /></div>
      <span className={s.coin}><BnbCoin /></span>
      <p className={s.name}>{name}<small>CipherFi</small></p>
      <p className={s.digits}>✳✳✳✳</p>
    </div>
  );
}
const FAN: [string, StaticImageData, Look][] = [
  ["Payments", APPS.payments.art, "wide"], ["Swap", APPS.swap.art, "full"], ["Borrow", APPS.borrow.art, "side"], ["Vaults", APPS.vaults.art, "wide"], ["Encrypt", APPS.shield.art, "full"],
];
const FACTS = [[Lock, "Encrypted", "balances"], [MessageCircleQuestionMark, "Yes or no", "proofs"], [FlaskConical, "BNB testnet,", "no real money"]] as const;

export function Hero() {
  return (
    <Track first data-tone="light" className={s.hero} aria-label="Introduction">
      <div className={s.fan} aria-hidden>
        {FAN.map(([name, art, look], k) => (
          <div key={name} className={s.slot} style={{ "--k": k } as CSSProperties}>
            <div className="enter" style={{ "--x": "34vw", "--y": "16vh", "--s": 0.8, "--d": `${k * 90}ms` } as CSSProperties}><ServiceCard name={name} art={art} look={look} eager={k < 3} /></div>
          </div>
        ))}
        <div className={s.stray}><div className="enter" style={{ "--x": "20vw", "--y": "10vh", "--d": "420ms" } as CSSProperties}><ServiceCard name="Passport" art={APPS.passport.art} look="full" /></div></div>
      </div>
      <div className={cx(s.copy, "px-5 pb-7 sm:px-10 sm:pb-10")}>
        <h1 aria-label="Move money with hidden numbers on BNB Chain." className="text-[clamp(38px,5.3vw,92px)] leading-[1.04] tracking-[-0.045em]">
          <span className="thin block"><Decode text="Move money with" />
            <span aria-hidden className={cx(s.pills, "enter max-sm:hidden!")} style={{ "--x": "60px", "--y": "0", "--d": "700ms" } as CSSProperties}>{[APPS.payments.art, APPS.swap.art, APPS.shield.art].map((a, i) => <span key={i}><Image src={a} alt="" fill sizes="160px" className="object-cover" /></span>)}</span>
          </span>
          <span className="block"><span className="font-extrabold"><Decode text="hidden numbers" from={16} stay={10} /></span> <span className="thin"><Decode text="on" from={31} /> <span className="whitespace-nowrap"><span aria-hidden className={cx(s.inline, "enter")} style={{ "--y": "0.4em", "--s": 0.4, "--d": "900ms" } as CSSProperties}><BnbCoin /></span><Decode text="BNB Chain." from={34} /></span></span></span>
        </h1>
        <div className="mt-5 grid items-end gap-x-12 gap-y-6 lg:mt-6 lg:grid-cols-[minmax(0,30rem)_auto] lg:justify-start">
          <p className="enter text-lg leading-snug text-muted sm:text-xl" style={{ "--d": "900ms" } as CSSProperties}>Pay, borrow, save and swap with encrypted balances. When someone needs proof you can pay, show them a yes, not your wallet.</p>
          <div className="enter flex flex-wrap gap-2.5" style={{ "--d": "1000ms" } as CSSProperties}>
            <Link href="/overview" className="inline-flex min-h-13 items-center rounded-full bg-primary px-7 text-lg font-bold text-on-primary hover:bg-primary/85">Open the app</Link>
            <Link href="/faucet" className="inline-flex min-h-13 items-center rounded-full border border-text/25 px-7 text-lg font-semibold hover:border-text">Get free test tokens</Link>
          </div>
        </div>
        <ul className="enter mt-6 flex flex-wrap gap-x-9 gap-y-3 text-sm leading-tight sm:mt-8" style={{ "--d": "1100ms" } as CSSProperties}>{FACTS.map(([Icon, a, b]) => <li key={a} className="flex items-center gap-3"><Icon size={22} strokeWidth={1.6} aria-hidden /><span><b className="font-bold">{a}</b> {b}</span></li>)}</ul>
      </div>
    </Track>
  );
}
