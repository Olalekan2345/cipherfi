import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Lock } from "lucide-react";
import { cx } from "@/lib/cx";
import wall from "@/art/wall.webp";
import { Token } from "@/components/Token";
import { APPS } from "@/lib/apps";
import { Track } from "./Motion";
import s from "./landing.module.css";

const STEPS = [
  ["Get free", "test tokens", "One click gives you test USDC, USDT and BNB. They have no real value, so try anything."],
  ["Turn on", "privacy", "Encrypt tUSDT and it becomes ctUSDT. From then on, your balance is only ✳✳✳✳✳ to everyone else."],
  ["Use it", "like normal", "Pay, lend, borrow, save and swap. The contracts do the maths without ever seeing the amounts."],
  ["Prove it", "with a yes", "Someone needs to know you can pay? They get one answer. They never get your numbers."],
] as const;
const Line = ({ a, children }: { a: ReactNode; children: ReactNode }) => <div className={s.line}><span>{a}</span><span style={{ display: "flex", alignItems: "center", gap: ".4em" }}>{children}</span></div>;
const hidden = <span style={{ color: "#f3ba2f", letterSpacing: ".08em", fontSize: ".72em" }}>✳✳✳✳✳</span>;
const LISTS: [string, ReactNode][] = [
  ["Test tokens", <><Line a={<Token symbol="USDCMock" size={20}>Test USDC</Token>}>5,000</Line><Line a={<Token symbol="tUSDT" size={20}>Test USDT</Token>}>5,000</Line><Line a={<Token symbol="tBNBx" size={20}>Test BNB</Token>}>5</Line></>],
  ["What others see", <><Line a="Your address">Public</Line><Line a="Amount encrypted">Public</Line><Line a="Your balance after">{hidden}</Line></>],
  ["Private actions", <><Line a="Payment to a friend">{hidden}</Line><Line a="Loan against BNB">{hidden}</Line><Line a="Holiday savings">{hidden}</Line></>],
  ["What they see", <><Line a="Can you cover it?"><b style={{ color: "#ffff00" }}>Yes</b></Line><Line a="What you hold">{hidden}</Line><Line a="What you owe">{hidden}</Line></>],
];
const cap: CSSProperties = { position: "absolute", left: "1.3em", bottom: "1.1em", right: "1.3em", fontSize: "1.55em", lineHeight: 1.1, fontWeight: 800, letterSpacing: "-.02em" };

function Phone() {
  return (
    <div className={s.phone} role="img" aria-label="Example of the CipherFi app on a phone. Amounts show as asterisks.">
      <div className={s.screen} aria-hidden>
        <span className={s.notch} />
        <div className={s.top}>
          <p style={{ fontSize: "1.3em", fontWeight: 600, color: "#575b6b" }}>Your private balance</p>
          <p style={{ fontSize: "2.5em", lineHeight: 1.25, letterSpacing: ".04em" }}>✳✳✳✳✳</p>
          <div style={{ display: "flex", gap: ".8em", marginTop: ".9em", fontSize: "1.3em", fontWeight: 600 }}>
            {[[ArrowUp, "Send"], [ArrowDown, "Receive"], [Lock, "Encrypt"]].map(([I, t]) => { const Icon = I as typeof Lock; return <span key={t as string} style={{ display: "flex", alignItems: "center", gap: ".35em", border: "1px solid #b9bccd", borderRadius: "9em", padding: ".45em .75em" }}><Icon size="1em" />{t as string}</span>; })}
          </div>
          <div className={s.reel}>
            {([[APPS.faucet, "Test tokens"], [APPS.shield, "tUSDT to ctUSDT"], [APPS.payments, "Payment sent"], [APPS.passport, "Yes, qualifies"]] as const).map(([app, t], i) => (
              <div key={t} className={s.slide}><Image src={app.art} alt="" fill sizes="300px" className="object-cover" /><span style={{ position: "absolute", inset: "45% 0 0", background: "linear-gradient(transparent, rgb(8 9 30 / .7))" }} /><span style={{ ...cap, color: "#fff", display: "flex", gap: ".4em", alignItems: "center" }}>{i === 3 && <Check size="1.1em" />}{t}</span></div>
            ))}
          </div>
        </div>
        {LISTS.map(([title, body], i) => <div key={title} className={s.list} data-on={i + 1}><p style={{ fontSize: "1.75em", fontWeight: 700, letterSpacing: "-.02em", paddingLeft: ".2em", marginBottom: ".2em" }}>{title}</p>{body}</div>)}
        <svg viewBox="0 0 298 110" style={{ position: "absolute", left: "15%", bottom: "-1.8em", width: "70%" }}><defs><linearGradient id="arc" x1="0" x2="1"><stop stopColor="#ffff00" /><stop offset=".5" stopColor="#f3ba2f" /><stop offset="1" stopColor="#ff5b3d" /></linearGradient></defs><path d="M62 30c52 0 72 34 72 80h30c0-46 20-80 72-80V4c-46 0-74 18-87 52C136 22 108 4 62 4z" fill="url(#arc)" /></svg>
      </div>
    </div>
  );
}

/** Pinned while you scroll through the four things a new person does. */
export function Story() {
  return (
    <Track steps={4} data-tone="dark" className={cx("dark z-10 bg-ink", s.story)} aria-label="How it works">
      <div className={s.pin}>
        <Image src={wall} alt="" fill sizes="100vw" className="object-cover" /><div className="absolute inset-0 bg-ink/40" />
        <svg viewBox="0 0 100 100" className={cx(s.spin, "-left-[13vw]")} aria-hidden><Star /></svg>
        <svg viewBox="0 0 100 100" className={cx(s.spin, "-right-[13vw]")} aria-hidden><Star /></svg>
        <div className={s.stage}>
          <div className={s.words}>{STEPS.map(([a, b], i) => <h2 key={b} data-on={i + 1} className={cx(s.word, "text-[clamp(30px,3.9vw,64px)] leading-[1.02] lg:text-left")}><span><span className="thin">{a}</span><br className="max-lg:hidden" /> <span className="font-extrabold">{b}</span></span></h2>)}</div>
          <Phone />
          <div className={s.words}>{STEPS.map(([, b, c], i) => <p key={b} data-on={i + 1} className={cx(s.word, "text-[clamp(17px,1.55vw,25px)] font-normal leading-snug text-text/85")}>{c}</p>)}</div>
        </div>
        <div className={s.dots} aria-hidden><span /><span /><span /><span /></div>
      </div>
    </Track>
  );
}
const Star = () => <g fill="currentColor">{[0, 45, 90, 135].map((a) => <rect key={a} x="46" y="2" width="8" height="96" rx="4" transform={`rotate(${a} 50 50)`} />)}</g>;
