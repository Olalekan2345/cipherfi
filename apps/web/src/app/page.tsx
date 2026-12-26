import Image from "next/image";
import Link from "next/link";
import { Lock } from "lucide-react";

const MODULES = [
  ["Encrypt and decrypt", "/shield", "Turn test tokens into encrypted ERC-7984 balances, and back."],
  ["Payments", "/payments", "Transfers, invoices, batches and escrow with hidden amounts."],
  ["Lend and Borrow", "/borrow", "Overcollateralised loans where the contract never sees your position."],
  ["Vaults", "/vaults", "Private savings goals, paid by real borrower interest."],
  ["Swap", "/swap", "Oracle-priced trades with a hidden size and limit."],
  ["Strategies", "/strategies", "Scheduled jobs with an encrypted budget."],
];
const cta = "inline-flex min-h-12 items-center rounded-lg px-5 font-semibold";
export default function Landing() {
  return (
    <div className="mx-auto max-w-6xl px-5">
      <header className="flex items-center justify-between py-5">
        <Image src="/brand/cipherfi-lockup-dark.svg" alt="CipherFi" width={160} height={44} priority className="h-10 w-auto" />
        <nav aria-label="Main" className="flex items-center gap-5 text-sm"><Link href="/docs" className="hidden min-h-11 items-center text-muted hover:text-text sm:flex">How it works</Link><Link href="/overview" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-semibold text-on-primary hover:bg-primary/85">Open app</Link></nav>
      </header>
      <main>
        <section className="grid items-center gap-10 py-14 lg:grid-cols-[1.05fr_1fr] lg:py-20">
          <div>
            <h1 className="text-4xl font-semibold leading-[1.08] sm:text-6xl">Prove you&apos;re good for it. Keep the numbers private.</h1>
            <p className="mt-5 max-w-xl text-lg text-muted">CipherFi is confidential finance on BNB Chain. Hold, pay, borrow and save with encrypted balances, then prove you qualify with a yes or no.</p>
            <div className="mt-8 flex flex-wrap gap-3"><Link href="/overview" className={`${cta} bg-primary text-on-primary hover:bg-primary/85`}>Open the testnet app</Link><Link href="/faucet" className={`${cta} border border-line hover:border-muted`}>Get test tokens</Link></div>
            <p className="mt-5 text-sm text-gold">Runs on BNB testnet. Test tokens only, not audited.</p>
          </div>
          <PassportExample />
        </section>
        <section className="border-t border-line py-16">
          <h2 className="max-w-2xl text-3xl font-semibold">On most chains, your balance is everyone&apos;s business</h2>
          <p className="mt-4 max-w-2xl text-muted">Anyone who knows your address can read what you hold, what you owe and the price that liquidates you. CipherFi keeps those values encrypted on chain and still enforces the rules, because its contracts compute on the ciphertext with Zama&apos;s fully homomorphic encryption.</p>
        </section>
        <section className="border-t border-line py-16">
          <h2 className="text-3xl font-semibold">One private account, six services</h2>
          <ul className="mt-8 grid gap-x-10 sm:grid-cols-2">{MODULES.map(([n, h, d]) => <li key={n} className="border-t border-line"><Link href={h} className="group block py-5"><span className="font-semibold group-hover:text-primary">{n}</span><span className="mt-1 block text-sm text-muted">{d}</span></Link></li>)}</ul>
        </section>
        <section className="border-t border-line py-16">
          <h2 className="text-3xl font-semibold">What stays public</h2>
          <p className="mt-4 max-w-2xl text-muted">Confidential doesn&apos;t mean anonymous. Addresses, times, the contracts you use, and the amounts you encrypt or decrypt are visible to anyone. <Link href="/docs" className="text-text underline underline-offset-4">See the full table</Link></p>
        </section>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-8 text-sm text-muted"><p>Your capital. Your strategy. Your privacy.</p><p>Built with Zama FHEVM. Not affiliated with Zama or BNB Chain.</p></footer>
    </div>
  );
}
function PassportExample() {
  const hidden = <span className="inline-flex items-center gap-1.5 text-gold"><Lock size={13} aria-hidden />Encrypted</span>;
  return (
    <figure className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <figcaption className="mb-5 flex items-center justify-between text-sm text-muted"><span>Example of a Capital Passport</span><Image src="/brand/cipherfi-icon-dark.svg" alt="" width={30} height={30} /></figcaption>
      <p className="text-xl font-semibold">Is net collateral at least $1,000 after debt?</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-card border border-line bg-bg p-4"><p className="text-sm text-muted">The borrower sees</p><dl className="num mt-3 grid gap-2 text-sm"><div className="flex justify-between"><dt>Collateral</dt><dd className="font-semibold">$2,000.00</dd></div><div className="flex justify-between"><dt>Debt</dt><dd className="font-semibold">$800.00</dd></div></dl></div>
        <div className="rounded-card border border-line bg-bg p-4"><p className="text-sm text-muted">The verifier sees</p><dl className="mt-3 grid gap-2 text-sm"><div className="flex justify-between"><dt>Collateral</dt><dd>{hidden}</dd></div><div className="flex justify-between"><dt>Debt</dt><dd>{hidden}</dd></div></dl></div>
      </div>
      <p className="mt-4 rounded-card bg-primary px-4 py-3 text-lg font-semibold text-on-primary">Answer: yes, qualifies</p>
    </figure>
  );
}
