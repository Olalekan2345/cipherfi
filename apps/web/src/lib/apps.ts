import type { StaticImageData } from "next/image";
import access from "@/art/access.webp";
import borrow from "@/art/borrow.webp";
import duel from "@/art/duel.webp";
import encrypt from "@/art/encrypt.webp";
import launch from "@/art/launch.webp";
import lend from "@/art/lend.webp";
import loans from "@/art/loans.webp";
import passport from "@/art/passport.webp";
import payments from "@/art/payments.webp";
import payroll from "@/art/payroll.webp";
import sales from "@/art/sales.webp";
import strategies from "@/art/strategies.webp";
import swap from "@/art/swap.webp";
import team from "@/art/team.webp";
import vaults from "@/art/vaults.webp";

export type App = { href: string; name: string; art: StaticImageData; art2: StaticImageData; what: string; steps: [string, string, string] };
/** One plain description of each app, used by the landing page, the page headers and the connect screens. */
export const APPS = {
  overview: { href: "/overview", name: "Overview", art: vaults, art2: access, what: "Everything you hold and owe, in one place that only you can read.", steps: ["Connect your wallet", "Press Reveal and sign a free message", "Your numbers appear in this tab and nowhere else"] },
  shield: { href: "/shield", name: "Encrypt and decrypt", art: encrypt, art2: swap, what: "Turn ordinary test tokens into private ones, and back, one for one.", steps: ["Pick a token and type an amount", "Approve it, then encrypt it", "Your new balance is hidden. Decrypt it whenever you like"] },
  payments: { href: "/payments", name: "Payments", art: payments, art2: encrypt, what: "Send money, invoices and escrow without publishing the amount. Who paid whom, and when, is still public.", steps: ["Enter a wallet address and an amount", "Your browser encrypts the amount before it leaves", "Only you and the person you pay can read it"] },
  swap: { href: "/swap", name: "Swap", art: swap, art2: encrypt, what: "Trade one private token for another at the public oracle price. Your size and your limit stay hidden.", steps: ["Pick two tokens and an amount", "Set the lowest price you accept", "If the price is worse than that, nothing moves"] },
  lend: { href: "/lend", name: "Lend", art: lend, art2: vaults, what: "Supply cUSDC and earn what borrowers pay. Nobody can see how much you supplied.", steps: ["Encrypt some USDC", "Supply it to the pool", "Interest builds up. Withdraw when the pool has cash"] },
  borrow: { href: "/borrow", name: "Borrow", art: borrow, art2: lend, what: "Borrow cUSDC against your BNB. The contract checks your limit without seeing your numbers.", steps: ["Add ctBNB as collateral", "Borrow up to 70% of what it is worth", "Repay to free your collateral"] },
  vaults: { href: "/vaults", name: "Vaults", art: vaults, art2: lend, what: "Save towards a target only you can see. Your savings earn what real borrowers pay.", steps: ["Choose a purpose and a private target", "Add cUSDC whenever you want", "Check if you got there without showing how much you have"] },
  passport: { href: "/passport", name: "Capital Passport", art: passport, art2: access, what: "Prove you can afford something without showing your money. The other person sees yes or no, never a number.", steps: ["Someone asks one question, or you pick one", "You agree, or you say no", "They see the answer and none of your numbers"] },
  strategies: { href: "/strategies", name: "Strategies", art: strategies, art2: payments, what: "Approve one job on a schedule, with a hidden budget. The contract can do that job and nothing else.", steps: ["Choose a job: repay, save or pay someone", "Set how often, how much and a total budget", "It runs when due. Stop it at any time"] },
  loans: { href: "/loans", name: "Private loans", art: loans, art2: passport, what: "Lend to someone you know. The money moves only if their Passport says yes, and only you two see the amount.", steps: ["The lender offers an amount, a price and a question", "The borrower's Passport answers it, yes or no", "On a yes the money arrives. On a no it goes straight back"] },
  sales: { href: "/sales", name: "Sealed sales", art: sales, art2: encrypt, what: "Sell to the highest bidder. You learn the winning price at the end, and nobody ever learns the other bids.", steps: ["The seller puts tokens up and sets a hidden minimum", "Everyone bids with encrypted amounts", "One bidder gets the tokens. The others get their money back"] },
  team: { href: "/team", name: "Team treasury", art: team, art2: vaults, what: "Money for 2 to 8 people. Nothing leaves without enough approvals, and only the team sees the amounts.", steps: ["Create a team and choose how many must approve", "Add money and, if you like, a hidden 30-day budget", "Someone proposes a payment. The last approval sends it"] },
  payroll: { href: "/payroll", name: "Payroll", art: payroll, art2: team, what: "Pay your whole team at once without publishing anyone's salary. Upload a sheet, paste a list or send an invite link.", steps: ["Add people from Excel, by hand or by link", "Set what each one gets and when payday is", "Pay everyone with one confirmation. Each person sees only their own pay"] },
  launch: { href: "/launch", name: "Launchpad", art: launch, art2: swap, what: "Launch your own confidential token and trade it. Nobody sees how much anyone buys, sells or holds.", steps: ["Pick a name, a picture and how many will exist", "People put in hidden amounts. Everyone gets the same price", "Trade in short rounds. Only each round's total is ever shown"] },
  duel: { href: "/duel", name: "Rock, paper, scissors", art: duel, art2: launch, what: "Play a friend, a stranger or the house for test tokens. Both moves stay hidden, and the contract finds the winner without showing them to anyone else.", steps: ["Pick a move and a stake. Your browser encrypts the move", "The other side does the same. Nobody can peek or change a move", "The winner is paid at once. Only you two know who it was"] },
  access: { href: "/access", name: "View access", art: access, art2: passport, what: "Let your accountant or auditor read your real numbers until a date you choose. They can look, never move.", steps: ["Enter the wallet of someone you trust", "Pick what they may read, and until when", "Send them the link. End it early at any time"] },
  activity: { href: "/activity", name: "Activity", art: strategies, art2: access, what: "Every transaction in its own group, sent, received, encrypted, decrypted and more, each with its link on BscScan.", steps: ["Connect your wallet", "Pick a group, or search by wallet, token or date", "Open the transaction on BscScan with one click"] },
  faucet: { href: "/faucet", name: "Test tokens", art: lend, art2: encrypt, what: "Free tokens for trying CipherFi. Everything here is on BNB testnet and has no monetary value.", steps: ["Get a little testnet BNB for gas", "Claim your test tokens", "Encrypt them and start"] },
  docs: { href: "/docs", name: "How it works", art: encrypt, art2: passport, what: "What CipherFi hides, what it can't, and what you are trusting.", steps: ["", "", ""] },
  settings: { href: "/settings", name: "Settings", art: encrypt, art2: access, what: "Control who can move your tokens, and when your numbers hide by themselves.", steps: ["Connect your wallet", "See which contracts can move your tokens", "Remove any permission you no longer want"] },
} satisfies Record<string, App>;
export type AppKey = keyof typeof APPS;
