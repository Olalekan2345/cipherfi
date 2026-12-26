import type { StaticImageData } from "next/image";
import borrow from "@/art/borrow.webp";
import encrypt from "@/art/encrypt.webp";
import lend from "@/art/lend.webp";
import passport from "@/art/passport.webp";
import payments from "@/art/payments.webp";
import strategies from "@/art/strategies.webp";
import swap from "@/art/swap.webp";
import vaults from "@/art/vaults.webp";

export type App = { href: string; name: string; art: StaticImageData; art2: StaticImageData; what: string; steps: [string, string, string] };
/** One plain description of each app, used by the landing page, the page headers and the connect screens. */
export const APPS = {
  overview: { href: "/overview", name: "Overview", art: passport, art2: vaults, what: "Everything you hold and owe, in one place that only you can read.", steps: ["Connect your wallet", "Press Reveal and sign a free message", "Your numbers appear in this tab and nowhere else"] },
  shield: { href: "/shield", name: "Encrypt and decrypt", art: encrypt, art2: swap, what: "Turn ordinary test tokens into private ones, and back, one for one.", steps: ["Pick a token and type an amount", "Approve it, then encrypt it", "Your new balance is hidden. Decrypt it whenever you like"] },
  payments: { href: "/payments", name: "Payments", art: payments, art2: borrow, what: "Send money, invoices and escrow without publishing the amount. Who paid whom, and when, is still public.", steps: ["Enter a wallet address and an amount", "Your browser encrypts the amount before it leaves", "Only you and the person you pay can read it"] },
  swap: { href: "/swap", name: "Swap", art: swap, art2: payments, what: "Trade one private token for another at the public oracle price. Your size and your limit stay hidden.", steps: ["Pick two tokens and an amount", "Set the lowest price you accept", "If the price is worse than that, nothing moves"] },
  lend: { href: "/lend", name: "Lend", art: lend, art2: strategies, what: "Supply cUSDC and earn what borrowers pay. Nobody can see how much you supplied.", steps: ["Encrypt some USDC", "Supply it to the pool", "Interest builds up. Withdraw when the pool has cash"] },
  borrow: { href: "/borrow", name: "Borrow", art: borrow, art2: encrypt, what: "Borrow cUSDC against your BNB. The contract checks your limit without seeing your numbers.", steps: ["Add ctBNB as collateral", "Borrow up to 70% of what it is worth", "Repay to free your collateral"] },
  vaults: { href: "/vaults", name: "Vaults", art: vaults, art2: passport, what: "Save towards a target only you can see. Your savings earn what real borrowers pay.", steps: ["Choose a purpose and a private target", "Add cUSDC whenever you want", "Check if you got there without showing how much you have"] },
  passport: { href: "/passport", name: "Capital Passport", art: passport, art2: strategies, what: "Prove you can afford something without showing your money. The other person sees yes or no, never a number.", steps: ["Someone asks one question, or you pick one", "You agree, or you say no", "They see the answer and none of your numbers"] },
  strategies: { href: "/strategies", name: "Strategies", art: strategies, art2: payments, what: "Approve one job on a schedule, with a hidden budget. The contract can do that job and nothing else.", steps: ["Choose a job: repay, save or pay someone", "Set how often, how much and a total budget", "It runs when due. Stop it at any time"] },
  activity: { href: "/activity", name: "Activity", art: strategies, art2: encrypt, what: "Your transactions, and what the public chain shows about you.", steps: ["Connect your wallet", "See what you sent from this browser", "Compare it with what everyone else can see"] },
  faucet: { href: "/faucet", name: "Test tokens", art: lend, art2: swap, what: "Free tokens for trying CipherFi. Everything here is on BNB testnet and has no monetary value.", steps: ["Get a little testnet BNB for gas", "Claim your test tokens", "Encrypt them and start"] },
  docs: { href: "/docs", name: "How it works", art: encrypt, art2: passport, what: "What CipherFi hides, what it can't, and what you are trusting.", steps: ["", "", ""] },
  settings: { href: "/settings", name: "Settings", art: borrow, art2: swap, what: "Control who can move your tokens and what this browser can decrypt.", steps: ["Connect your wallet", "See which contracts can move your tokens", "Remove any permission you no longer want"] },
} satisfies Record<string, App>;
export type AppKey = keyof typeof APPS;
