import { pad, toEventSelector, type AbiEvent, type Address, type Hex } from "viem";
import * as abis from "@/generated/abis";
import { D, NAMES, assetByToken } from "./contracts";
import type { Checked, Status } from "./log";
/**
 * Sorts one wallet's transactions into plain groups. Two sources are joined by transaction hash: what this browser
 * sent, and the public events that name the wallet. Only public facts are used or kept, never an amount.
 */
export const KINDS = {
  send: "Sent", receive: "Received", encrypt: "Encrypted", decrypt: "Decrypted", payroll: "Payroll", deals: "Invoices and escrow", swap: "Swaps",
  lend: "Lending and borrowing", save: "Savings", passport: "Passport", loans: "Private loans", sales: "Sealed sales", launch: "Launchpad", duel: "Games", team: "Team treasury",
  pilot: "Strategies", access: "Permissions", tokens: "Test tokens", other: "Other",
} as const;
export type Kind = keyof typeof KINDS;
/** Always offered, even when empty, because these are what people look for first. */
export const MAIN: Kind[] = ["send", "receive", "encrypt", "decrypt"];

/** The first match wins, so the exact phrases come before the loose ones. */
const RULES: [RegExp, Kind][] = [
  [/^Allow .+ to use|^Remove .+ from (cUSDC|ctBNB|ctUSDT)$|^(Share read|End) access/, "access"],
  [/^(Launch token|Join launch of|Trade .+ in round|Take back order in|(Close|Settle|Undo|Collect from) .+ of) /, "launch"], // before the loose ones: a token can be called anything
  [/^(Start game|Play game|Play the house|Call off game|Top up the house)/, "duel"],
  [/^Send /, "send"],
  [/payroll/i, "payroll"],
  [/^Encrypt |^Approve (USDCMock|tUSDT|tBNBx)$/, "encrypt"],
  [/decrypt|^Release public tokens/i, "decrypt"],
  [/invoice|escrow|proof of payment/i, "deals"],
  [/swap/i, "swap"],
  [/goal|^Share result/i, "save"],
  [/strateg/i, "pilot"],
  [/loan/i, "loans"],
  [/\bsale\b|\bbid\b/i, "sales"],
  [/\bteam\b|proposal|^Propose|^Run payment again/i, "team"],
  [/collateral|borrow|repay|supply|cUSDC$|pool usage|proven rate|liquidation/i, "lend"],
  [/proof|request|passport/i, "passport"],
  [/test tokens/i, "tokens"],
];
export const kindOf = (label: string): Kind => RULES.find(([r]) => r.test(label))?.[1] ?? "other";

/** One transaction. `with` lists the other wallets in it, when the public record names them. */
export type Item = { hash: Hex; at: number; kind: Kind; title: string; with: Address[]; state: Checked["state"]; mine: boolean };
/** A public event, already put into words. `weight` decides which one names a transaction that has several. */
export type Found = { hash: Hex; at: number; kind: Kind; title: string; with: Address[]; weight: number };

// ------------------------------------------------------------------ public events

export type Log = { address: Address; topics: Hex[]; transactionHash: Hex; blockNumber: Hex; logIndex: Hex; blockTimestamp?: Hex };
type Role = [role: string, kind: Kind, title: string, other?: string];
/** For each event: the input that has to be you, and what it then means. `other` is the input with the other wallet. */
const MEANING: Record<string, Record<string, Role[]>> = {
  faucet: { Claimed: [["user", "tokens", "Test tokens claimed"]] },
  margin: { Deposited: [["user", "lend", "Collateral added"]], WithdrawalProcessed: [["user", "lend", "Collateral withdrawal"]], Seized: [["user", "lend", "Collateral taken to repay a loan", "to"], ["to", "lend", "Collateral from a liquidation", "user"]] },
  lend: { Supplied: [["user", "lend", "Supplied to the pool"]], Withdrawn: [["user", "lend", "Withdrawal from the pool"]], BorrowProcessed: [["user", "lend", "Borrowed from the pool"]], Repaid: [["user", "lend", "Repayment to the pool"]], LiquidationProcessed: [["user", "lend", "Liquidation of your loan", "liquidator"], ["liquidator", "lend", "Liquidation", "user"]] },
  vault: { GoalCreated: [["owner", "save", "Goal created"]], GoalDeposit: [["from", "save", "Added to a goal"]], GoalShared: [["viewer", "save", "Goal result shared with you"]] },
  swap: { Swapped: [["user", "swap", "Swap"]], Funded: [["from", "swap", "Added to the swap's tokens"]] },
  passport: { Issued: [["subject", "passport", "Proof issued", "verifier"], ["verifier", "passport", "Proof received", "subject"]], Requested: [["verifier", "passport", "Proof requested", "subject"], ["subject", "passport", "Someone asked for a proof", "verifier"]], Opened: [["verifier", "passport", "Proof opened"]] },
  pay: { BatchPaid: [["from", "send", "Sent to several people"]], InvoiceCreated: [["payee", "deals", "Invoice created", "payer"], ["payer", "deals", "Invoice received", "payee"]], EscrowCreated: [["payer", "deals", "Escrow funded", "payee"], ["payee", "deals", "Escrow opened for you", "payer"]], ProofGranted: [["viewer", "deals", "Proof of payment received"]] },
  pilot: { MandateCreated: [["owner", "pilot", "Strategy approved"]], MandateRun: [["keeper", "pilot", "Strategy run"]], EmergencyStop: [["owner", "pilot", "Strategies stopped or resumed"]] },
  loans: { Offered: [["lender", "loans", "Loan offered", "borrower"], ["borrower", "loans", "Loan offer received", "lender"]] },
  treasury: { TeamCreated: [["by", "team", "Team created"]], Funded: [["from", "team", "Added to team money"]], Proposed: [["by", "team", "Proposal made"]], Approved: [["by", "team", "Proposal approved"]] },
  sale: { Opened: [["seller", "sales", "Sale started"]], BidPlaced: [["bidder", "sales", "Bid placed"]], Claimed: [["bidder", "sales", "Collected from a sale"]] },
  payroll: { Paid: [["person", "payroll", "Pay received", "admin"], ["admin", "payroll", "Pay sent", "person"]], PayrollCreated: [["admin", "payroll", "Payroll created"]], PlanChanged: [["admin", "payroll", "Payroll schedule changed"]], RunStarted: [["by", "payroll", "Pay run started"]], PersonSet: [["person", "payroll", "Your pay was set"]], PersonRemoved: [["person", "payroll", "You were taken off a payroll"]] },
  launch: { Launched: [["creator", "launch", "Token launched"]], Ordered: [["who", "launch", "Order in a token launch or round"]], TakenBack: [["who", "launch", "Order taken back"]], RoundClosed: [["by", "launch", "Round closed"]], RoundSettled: [["by", "launch", "Round settled"]], RoundUndone: [["by", "launch", "Round undone"]], PaidOut: [["who", "launch", "Paid out from a launch or round"]] },
  duel: { Started: [["starter", "duel", "Game started", "rival"], ["rival", "duel", "Someone challenged you to a game", "starter"]], Played: [["starter", "duel", "Game finished", "rival"], ["rival", "duel", "Game played", "starter"]], CalledOff: [["starter", "duel", "Game called off"]], HouseFunded: [["from", "duel", "Added to the house"]] },
  token: { UnwrapRequested: [["receiver", "decrypt", "Decryption requested"]], UnwrapFinalized: [["receiver", "decrypt", "Public tokens released"]], OperatorSet: [["holder", "access", "Token permission changed"]] },
};
const ABI = { faucet: abis.faucetAbi, margin: abis.marginAbi, lend: abis.lendAbi, vault: abis.vaultAbi, swap: abis.swapAbi, passport: abis.passportAbi, pay: abis.payAbi, pilot: abis.pilotAbi, loans: abis.loansAbi, treasury: abis.treasuryAbi, sale: abis.saleAbi, payroll: abis.payrollAbi, launch: abis.launchAbi, duel: abis.duelAbi, token: abis.tokenAbi } as const;
const EVENTS = new Map<string, { name: string; indexed: string[] }>();
for (const [k, abi] of Object.entries(ABI)) for (const e of abi) if (e.type === "event") EVENTS.set(`${k}${toEventSelector(e as AbiEvent)}`, { name: e.name, indexed: (e as AbiEvent).inputs.filter((i) => i.indexed).map((i) => i.name!) });
const MOVED = toEventSelector(abis.tokenAbi.find((e) => e.type === "event" && e.name === "ConfidentialTransfer") as AbiEvent);

const ZERO = "0x0000000000000000000000000000000000000000";
const MODULES = ["faucet", "margin", "lend", "vault", "swap", "passport", "pay", "pilot", "loans", "treasury", "sale", "payroll", "launch", "duel"] as const;
const OWN = new Map<string, (typeof MODULES)[number]>(MODULES.filter((k) => D[k] !== ZERO).map((k) => [D[k].toLowerCase(), k]));
const HOME: Record<(typeof MODULES)[number], Kind> = { faucet: "tokens", margin: "lend", lend: "lend", vault: "save", swap: "swap", passport: "passport", pay: "deals", pilot: "pilot", loans: "loans", treasury: "team", sale: "sales", payroll: "payroll", launch: "launch", duel: "duel" };
const addressIn = (topic?: Hex) => `0x${(topic ?? "").slice(-40)}` as Address;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What one public event means for `me`, or nothing when it isn't worth a line. */
export function meaning(l: Log, me: Address): Omit<Found, "hash" | "at"> | undefined {
  const token = assetByToken(l.address);
  if (token && l.topics[0] === MOVED) {
    const from = addressIn(l.topics[1]), to = addressIn(l.topics[2]), out = same(from, me), other = out ? to : from, s = token.symbol, app = OWN.get(other.toLowerCase());
    if (from === ZERO) return { kind: "encrypt", title: `Encrypted into ${s}`, with: [], weight: 2 };
    if (to === ZERO) return { kind: "decrypt", title: `Decrypted ${s}`, with: [], weight: 2 };
    if (!app) return { kind: out ? "send" : "receive", title: `${out ? "Sent" : "Received"} ${s}`, with: same(other, l.address) ? [] : [other], weight: 1 };
    // Money a team or an escrow pays out arrives like any other payment.
    if (!out && (app === "treasury" || app === "pay")) return { kind: "receive", title: `Received ${s} from ${NAMES[other.toLowerCase()]}`, with: [], weight: 1 };
    return { kind: HOME[app], title: `${s} ${out ? "to" : "from"} ${NAMES[other.toLowerCase()]}`, with: [], weight: 1 };
  }
  const key = token ? "token" : OWN.get(l.address.toLowerCase()), event = key && EVENTS.get(`${key}${l.topics[0]}`);
  if (!key || !event) return undefined;
  const input = (name: string) => addressIn(l.topics[event.indexed.indexOf(name) + 1]);
  const role = MEANING[key]?.[event.name]?.find(([r]) => same(input(r), me));
  if (!role) return undefined;
  return { kind: role[1], title: token ? `${role[2]}, ${token.symbol}` : role[2], with: role[3] ? [input(role[3])].filter((a) => a !== ZERO && !OWN.has(a)) : [], // the house and "anyone" aren't wallets
    weight: key === "token" ? (role[1] === "access" ? 0 : 3) : event.name === "RunStarted" ? 3 : 4 }; // who was paid says more than that a run began
}

/** The questions to ask a node, as few as possible: which contracts name a wallet in which position. */
const PER_QUERY = 10;
const QUESTIONS: { at: number; contracts: Hex[] }[] = [1, 2, 3].flatMap((at) => {
  const named = (k: string) => [...EVENTS].some(([id, e]) => id.startsWith(`${k}0x`) && (id === `token${MOVED}` ? at < 3 : MEANING[k]?.[e.name]?.some(([r]) => e.indexed.indexOf(r) === at - 1)));
  const list = Object.keys(NAMES).filter((a) => named(OWN.get(a) ?? "token")) as Hex[];
  return Array.from({ length: Math.ceil(list.length / PER_QUERY) }, (_, i) => ({ at, contracts: list.slice(i * PER_QUERY, (i + 1) * PER_QUERY) }));
});
type Ask = { address: Hex | Hex[]; topics?: (Hex | null)[]; fromBlock: Hex; toBlock: Hex };
export type Node = { request: (a: { method: "eth_getLogs"; params: [Ask] }) => Promise<unknown> };
/** BNB Chain's own contract. It writes an event in every block, so a node that shows none has thrown that block away. */
const EVERY_BLOCK = "0x0000000000000000000000000000000000001000";
/** Blocks per question. Both nodes accept this many. */
export const STRETCH = 5_000;
export class Forgotten extends Error {}
const hex = (n: number) => `0x${n.toString(16)}` as Hex;
const read = (logs: Log[], me: Address): Found[] => logs.flatMap((l) => { const m = meaning(l, me); return m ? [{ ...m, hash: l.transactionHash, at: Number(l.blockTimestamp ?? 0) }] : []; });
const range = (n: number, head: number) => { const from = D.startBlock + n * STRETCH, end = from + STRETCH - 1; return { from, to: Math.max(from, Math.min(end, head - 3)), full: end < head - 20 }; }; // the last few blocks haven't reached every server

/**
 * Every public event that names `me` in one stretch of blocks. Some servers behind the free node answer "none" for
 * blocks they no longer have, so the first and last block must show that they are still there.
 */
export async function recent(node: Node, me: Address, n: number, head: number): Promise<Found[]> {
  const { from, to } = range(n, head), who = pad(me).toLowerCase() as Hex, ask = (a: Ask) => node.request({ method: "eth_getLogs", params: [a] }) as Promise<Log[]>;
  const [first, last, ...logs] = await Promise.all([from, to].map((b) => ask({ address: EVERY_BLOCK, fromBlock: hex(b), toBlock: hex(b) }))
    .concat(QUESTIONS.map((q) => ask({ address: q.contracts, topics: [...Array<null>(q.at).fill(null), who], fromBlock: hex(from), toBlock: hex(to) }))));
  if (!first.length || !last.length) throw new Forgotten();
  return read(logs.flat(), me);
}
/** What others sent or addressed to `me` in an older stretch, in one question. That node allows one a second. */
export async function older(node: Node, me: Address, n: number, head: number): Promise<Found[]> {
  const { from, to } = range(n, head);
  return read((await node.request({ method: "eth_getLogs", params: [{ address: Object.keys(NAMES) as Hex[], topics: [null, null, pad(me).toLowerCase() as Hex], fromBlock: hex(from), toBlock: hex(to) }] })) as Log[], me);
}

// ------------------------------------------------------------------ one list

/** One line per transaction. What this browser called it wins, because that is what the person pressed. */
export function join(sent: Checked[], found: Found[]): Item[] {
  const chain = new Map<Hex, Found>();
  for (const f of found) {
    const old = chain.get(f.hash);
    if (!old) { chain.set(f.hash, { ...f }); continue; }
    const top = f.weight > old.weight ? f : old, both = [...old.with, ...f.with];
    chain.set(f.hash, { ...top, with: both.filter((a, i) => both.findIndex((b) => same(a, b)) === i) });
  }
  const mine = sent.map((e): Item => { const f = chain.get(e.hash); return { hash: e.hash, at: f?.at || e.at, kind: kindOf(e.label), title: e.label, with: f?.with ?? [], state: f ? "success" : e.state, mine: true }; });
  const known = new Set(sent.map((e) => e.hash));
  const rest = [...chain.values()].filter((f) => !known.has(f.hash)).map((f): Item => ({ hash: f.hash, at: f.at, kind: f.kind, title: f.title, with: f.with, state: "success" satisfies Status, mine: false }));
  return [...mine, ...rest].sort((a, b) => b.at - a.at);
}
/** Matches what someone types: a name, a wallet, a transaction hash or a date. */
export function matches(i: Item, text: string, date: string): boolean {
  const all = `${i.title} ${KINDS[i.kind]} ${i.hash} ${i.with.join(" ")} ${date}`.toLowerCase();
  return text.toLowerCase().trim().split(/\s+/).every((w) => all.includes(w));
}

// ------------------------------------------------------------------ what was already found

/** Stretches already read, counted from CipherFi's first block, and the events in them. Nodes forget events, this browser doesn't. */
export type Seen = { done: number[]; list: Found[] };
const key = (a: string) => `cipherfi.events.${D.startBlock}.${a.toLowerCase()}`;
export function seen(a?: string): Seen {
  const none = { done: [], list: [] };
  if (!a || typeof window === "undefined") return none;
  try { return JSON.parse(localStorage.getItem(key(a)) ?? "null") ?? none; } catch { return none; }
}
export function keep(a: string, s: Seen) { try { localStorage.setItem(key(a), JSON.stringify({ ...s, list: s.list.slice(0, 1_000) })); } catch { /* storage full or blocked */ } }
/** Adds events, each of them once, and ticks off the stretch. The newest one is still growing, so it stays open. */
export function add(s: Seen, more: Found[], n: number, head: number): Seen {
  const id = (f: Found) => `${f.hash}${f.title}${f.with}`, all = new Map([...s.list, ...more].map((f) => [id(f), f]));
  return { done: !range(n, head).full || s.done.includes(n) ? s.done : [...s.done, n], list: [...all.values()].sort((a, b) => b.at - a.at) };
}
/** Stretches not read yet, newest first. */
export function todo(s: Seen, head: number): number[] {
  const top = Math.floor((head - D.startBlock) / STRETCH), done = new Set(s.done);
  return Array.from({ length: Math.max(0, top + 1) }, (_, i) => top - i).filter((n) => !done.has(n));
}
