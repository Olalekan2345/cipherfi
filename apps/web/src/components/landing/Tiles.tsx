import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { cx } from "@/lib/cx";
import { APPS, type AppKey } from "@/lib/apps";
import { Seen } from "./Motion";
import s from "./landing.module.css";

/** App, thin words, bold word, plain line, share of its column. */
const COLS: [AppKey, string, string, string, number][][] = [
  [["shield", "Go", "private", "Turn ordinary tokens into hidden ones.", 1], ["payments", "Pay", "anyone", "Send, invoice or hold in escrow. Only you two see the amount.", 1.9]],
  [["swap", "Swap", "tokens", "Trade without showing your size.", 0.75], ["passport", "Capital", "Passport", "Prove you can pay with a yes or no. Your numbers stay yours.", 2], ["strategies", "Set it", "and leave it", "Schedule repay, save and pay jobs.", 0.75]],
  [["borrow", "Borrow", "against BNB", "Your limit is checked without anyone seeing your loan. Or lend and earn.", 1.9], ["vaults", "Save", "for a goal", "A target only you can see.", 1]],
];
/** On tall tiles, the part of the picture to keep. */
const SIDE: Partial<Record<AppKey, string>> = { borrow: "10% 50%", payments: "36% 50%" };
const MORE: [AppKey, string][] = [["launch", "a token launchpad"], ["duel", "a game nobody can cheat at"], ["payroll", "private payroll"], ["loans", "private loans"], ["sales", "sealed-bid sales"], ["team", "a team treasury"], ["access", "read access for your accountant"]];
export function Tiles() {
  return (
    <section data-tone="light" className="relative z-20 -mt-[100svh] bg-bg px-5 pb-24 pt-28 sm:px-10 lg:pb-14 lg:pt-28" aria-labelledby="apps">
      <Seen amount={0.1} className="mx-auto max-w-[1440px]">
        <h2 id="apps" className="enter mb-7 text-[clamp(34px,4.4vw,72px)] leading-[1.03]"><span className="thin">Pick an app.</span> <span className="font-extrabold">Your balances stay hidden.</span></h2>
        <div className={s.bento}>{COLS.map((col, c) => (
          <div key={c} className={s.col}>{col.map(([key, thin, bold, line, grow], i) => (
            <Link key={key} href={APPS[key].href} className={cx(s.tile, "enter")} style={{ "--g": grow, "--s": 0.72, "--y": "60px", "--d": `${c * 90 + i * 110}ms` } as CSSProperties}>
              <Image src={APPS[key].art} alt="" fill sizes="(min-width: 900px) 560px, 100vw" className="object-cover" style={{ objectPosition: SIDE[key] }} placeholder="blur" />
              <span className={s.label}><span className="block text-[clamp(24px,2.1vw,36px)] leading-none tracking-[-0.015em]"><span className="thin">{thin}</span> <span className="font-extrabold">{bold}</span></span><span className="mt-2 block max-w-[34ch] text-[15px] font-medium leading-snug text-white/90">{line}</span></span>
            </Link>
          ))}</div>
        ))}</div>
        <p className="mt-6 text-[15px] text-muted">Everything shares one private account. <Link href="/lend" className="font-semibold text-text underline underline-offset-4">Lend</Link>, <Link href="/overview" className="font-semibold text-text underline underline-offset-4">see your whole position</Link> or <Link href="/activity" className="font-semibold text-text underline underline-offset-4">check what the public can see</Link>. There is more inside: {MORE.map(([key, text], i) => <span key={key}>{i > 0 && (i === MORE.length - 1 ? " and " : ", ")}<Link href={APPS[key].href} className="font-semibold text-text underline underline-offset-4">{text}</Link></span>)}.</p>
      </Seen>
    </section>
  );
}
