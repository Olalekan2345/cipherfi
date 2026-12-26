import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import { Ask } from "@/components/landing/Ask";
import { Header } from "@/components/landing/Header";
import { Hero } from "@/components/landing/Hero";
import { PassportScene } from "@/components/landing/PassportScene";
import { Story } from "@/components/landing/Story";
import { Tiles } from "@/components/landing/Tiles";
import { TryIt } from "@/components/landing/TryIt";

const SEEN: [string, boolean][] = [["Your wallet address", true], ["The time, and which app you used", true], ["Amounts you encrypt or decrypt", true], ["What you hold", false], ["Amounts you pay or receive", false], ["What you borrowed, and your limit", false], ["The price that would liquidate you", false], ["Your savings targets", false]];
const big = "text-[clamp(34px,4.4vw,72px)] leading-[1.03]";
export default function Landing() {
  return (
    <>
      <a href="#main" className="sr-only z-[60] rounded-full bg-primary px-5 py-3 text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <Header />
      <main id="main">
        <Hero />
        <Story />
        <Tiles />
        <PassportScene />
        <section data-tone="light" className="relative z-30 bg-bg px-5 pb-24 pt-10 sm:px-10" aria-labelledby="try">
          <div className="mx-auto max-w-[1440px]">
            <h2 id="try" className={big}><span className="thin">Try it.</span> <span className="font-extrabold">Move your side, watch theirs.</span></h2>
            <p className="mb-9 mt-4 max-w-[60ch] text-lg text-muted">An example that runs in this page. In the app, the contract works out the answer from your encrypted balance, so you can&apos;t fake it and nobody sees the amount.</p>
            <TryIt />
          </div>
        </section>
        <section data-tone="dark" className="dark relative z-30 bg-ink px-5 py-24 sm:px-10" aria-labelledby="public">
          <div className="mx-auto grid max-w-[1440px] gap-x-20 gap-y-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
            <div>
              <h2 id="public" className={big}><span className="thin">What shows,</span> <span className="font-extrabold">and what doesn&apos;t</span></h2>
              <p className="mt-6 max-w-[44ch] text-lg text-muted">On most chains, anyone with your address can read what you hold and what you owe. Here those stay encrypted. Private isn&apos;t the same as anonymous, though. Some things still show.</p>
              <Link href="/docs" className="mt-7 inline-flex min-h-13 items-center rounded-full bg-primary px-7 text-lg font-bold text-on-primary hover:bg-primary/85">Read the details</Link>
            </div>
            <ul className="grid content-start">{SEEN.map(([what, seen]) => <li key={what} className="flex items-center justify-between gap-6 border-b border-line py-4 text-lg last:border-0"><span className="font-semibold">{what}</span>{seen ? <span className="flex shrink-0 items-center gap-2 text-text"><Check size={17} aria-hidden />Public</span> : <span className="shrink-0 text-2xl leading-none text-gold"><span aria-hidden className="stars" /><span className="sr-only">Hidden</span></span>}</li>)}</ul>
          </div>
        </section>
        <Ask />
      </main>
      <footer data-tone="dark" className="dark relative z-30 bg-ink px-5 py-12 text-[15px] sm:px-10">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-end justify-between gap-8">
          <div><Image src="/brand/cipherfi-lockup-dark.svg" alt="CipherFi" width={152} height={44} className="h-10 w-auto" /><p className="mt-5 max-w-[52ch] text-muted">Runs on BNB testnet with test tokens that have no value. Not audited. Built with Zama FHEVM. Not affiliated with Zama, BNB Chain, Circle or Tether. Token logos belong to their owners.</p></div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-1 font-semibold">{[["/overview", "Open app"], ["/faucet", "Test tokens"], ["/docs", "How it works"]].map(([h, l]) => <Link key={h} href={h} className="inline-flex min-h-11 items-center hover:underline">{l}</Link>)}<a href="https://github.com/Olalekan2345/cipherfi" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center hover:underline">Source code</a></nav>
        </div>
      </footer>
    </>
  );
}
