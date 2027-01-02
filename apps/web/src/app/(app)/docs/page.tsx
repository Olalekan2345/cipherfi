import type { Metadata } from "next";
import { Page } from "@/components/Shell";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "How it works" };
const ROWS = [
  ["Encrypting or decrypting tokens", "The amount, your address, the time", "Nothing. This step is public"],
  ["Sending a payment", "Sender, recipient, asset, time", "The amount, and whether it went through"],
  ["Collateral and debt", "That you used the contract", "Both amounts, your limit, how close you are"],
  ["The lending pool", "Rates and a usage range such as 40 to 60%", "Total supplied, total borrowed, every position"],
  ["Capital Passport", "The question, the two addresses, the expiry", "Your numbers from everyone. The yes or no from everyone but you and a verifier who opens it"],
  ["Swaps", "The pair, your address, the time", "Size, price limit, whether it filled, whether you paid the fee"],
  ["Savings goals", "The purpose label and lock date", "Target, balance, whether you reached it"],
  ["Strategies", "The job, schedule and recipient", "Amount per run and the budget"],
  ["Private loans", "Lender, borrower, the question, the dates", "Every amount, and whether the money moved"],
  ["Sealed sales", "What is for sale, who bid, when it ends", "Every bid, the lowest price, who won and for how much"],
  ["Team treasury", "The team name, members, approvals, who gets paid", "Balances, payment amounts and the budget"],
  ["Payroll", "Who runs it, who is on it, the schedule, when each person was paid or got a new amount", "Every amount, the total, and whether it was covered. Names stay in the admin's browser"],
  ["Launchpad", "The token, its creator, who takes part in each round, each round's totals and price, the pool", "What each person puts in, buys, sells and holds, and whether they buy or sell"],
  ["Rock, paper, scissors", "Who plays whom, when, and the stake", "Both moves, who won and what was paid, from everyone but the two players"],
  ["View access", "Who you shared with, and until when", "The numbers, from everyone but you and that person"],
];
export default function Docs() {
  return (
    <Page app="docs">
      <Card title="What is public and what is encrypted">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Privacy table"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-line text-muted"><th scope="col" className="py-2 pr-4 font-bold">When you use</th><th scope="col" className="py-2 pr-4 font-bold">Anyone can see</th><th scope="col" className="py-2 font-bold">Stays encrypted</th></tr></thead><tbody>{ROWS.map((r) => <tr key={r[0]} className="border-b border-line align-top last:border-0"><th scope="row" className="py-3 pr-4 font-bold">{r[0]}</th><td className="py-3 pr-4 text-muted">{r[1]}</td><td className="py-3">{r[2]}</td></tr>)}</tbody></table></div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Computing on numbers it can't see"><p className="text-sm leading-relaxed text-muted">Your browser encrypts an amount before sending it. The contract adds, compares and selects on ciphertext using Zama&apos;s fully homomorphic encryption. When you borrow, it computes your limit and an encrypted yes or no, then transfers either your amount or an encrypted zero. The transaction looks the same both ways. That is why a confirmed transaction can move nothing, and why the app checks and tells you.</p></Card>
        <Card title="Confidential, not anonymous"><p className="text-sm leading-relaxed text-muted">Wallet addresses, timing and which contract you called are public on BNB Chain. If you encrypt 731.20 and decrypt 731.20 a minute later, anyone can connect them. If the pool has a single borrower, a usage range says something about that borrower.</p></Card>
        <Card title="What you are trusting"><p className="text-sm leading-relaxed text-muted">Zama&apos;s coprocessors to compute correctly and its key network not to decrypt without permission. Chainlink&apos;s testnet BNB price. CipherFi&apos;s contracts, which have tests but no independent audit. Test stablecoins are priced at a fixed $1. If you connect a phone, Privy and WalletConnect carry the connection: they can see your address, never your private balances.</p></Card>
        <Card title="A Passport is not a zero-knowledge proof"><p className="text-sm leading-relaxed text-muted">It is an answer the contract computed from your real encrypted state, readable by the people you allow. It describes the moment it was issued. The questions and thresholds are fixed, and you can answer the same verifier only once every 10 minutes, so nobody can narrow down your exact numbers by asking repeatedly.</p></Card>
      </div>
    </Page>
  );
}
