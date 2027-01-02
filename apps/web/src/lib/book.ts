import type { Address, Hex, PublicClient } from "viem";
import { coinAbi, erc20Abi, launchAbi, lendAbi, loansAbi, marginAbi, oracleAbi, payAbi, payrollAbi, saleAbi, tokenAbi, treasuryAbi, vaultAbi } from "@/generated/abis";
import { ASSETS, D, assetByToken, extras, hasLaunch, hasPayroll } from "./contracts";
import { short, worth } from "./format";
import { loanNumbers } from "./numbers";
import type { GroupKey } from "./access";
/**
 * Every number one wallet can read, gathered fresh from chain. The statement uses it for your own wallet and
 * View access uses it for a wallet that shared with you, so both always show the same thing.
 */
export type Line = {
  group: GroupKey; item: string; detail: string; at?: number; unit: string;
  handle?: Hex; contract?: Address; index?: bigint; up?: boolean; // encrypted, and how to scale it once read
  value?: bigint; // public already
  sign?: 1 | -1; // counts towards what the wallet owns or owes
};
export type Read = (items: { handle: Hex; contract: Address }[]) => Promise<(bigint | undefined)[]>;
export type Book = { owner: Address; at: number; price?: bigint; lines: Line[]; missing: number };
const RAY = 10n ** 27n, LAST = 50;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function gather(client: PublicClient, me: Address, groups: GroupKey[]): Promise<Line[]> {
  const has = (g: GroupKey) => groups.includes(g), out: Line[] = [];
  const all = async (address: Address, abi: unknown, functionName: string) => (await client.readContract({ address, abi, functionName, args: [me] } as never)) as readonly bigint[];
  /** The newest items first, and each one's number on this wallet's own list. */
  const ids = async (address: Address, abi: unknown, functionName: string) => { const l = await all(address, abi, functionName); return [l.slice(-LAST).reverse(), (i: number) => l.length - i] as const; };
  const each = async <T,>(list: readonly bigint[], address: Address, abi: unknown, functionName: string, args = (id: bigint): unknown[] => [id]) =>
    list.length ? ((await client.multicall({ allowFailure: false, contracts: list.map((id) => ({ address, abi, functionName, args: args(id) })) as never })) as T[]) : [];

  if (has("balances")) {
    const [pub, enc] = await Promise.all([
      client.multicall({ allowFailure: false, contracts: ASSETS.map((a) => ({ address: a.underlying, abi: erc20Abi, functionName: "balanceOf", args: [me] }) as const) }),
      client.multicall({ allowFailure: false, contracts: ASSETS.map((a) => ({ address: a.token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [me] }) as const) }),
    ]);
    ASSETS.forEach((a, i) => out.push({ group: "balances", item: `${a.symbol} balance`, detail: "Encrypted", unit: a.symbol, handle: enc[i] as Hex, contract: a.token, sign: 1 }));
    ASSETS.forEach((a, i) => out.push({ group: "balances", item: `${a.publicSymbol} balance`, detail: "Public", unit: a.publicSymbol, value: BigInt(pub[i] as bigint) / 10n ** BigInt(a.publicDecimals - 6), sign: 1 }));
  }
  if (has("position")) {
    const [coll, debt, shares, ix] = await client.multicall({ allowFailure: false, contracts: [
      { address: D.margin, abi: marginAbi, functionName: "collateralOf", args: [me] }, { address: D.lend, abi: lendAbi, functionName: "scaledDebtOf", args: [me] },
      { address: D.lend, abi: lendAbi, functionName: "sharesOf", args: [me] }, { address: D.lend, abi: lendAbi, functionName: "indexes" }] as const });
    out.push({ group: "position", item: "Collateral", detail: "Cipher Margin", unit: "ctBNB", handle: coll as Hex, contract: D.margin, sign: 1 });
    out.push({ group: "position", item: "Borrowed", detail: "Cipher Lend, with interest", unit: "cUSDC", handle: debt as Hex, contract: D.lend, index: ix[1], up: true, sign: -1 });
    out.push({ group: "position", item: "Supplied", detail: "Cipher Lend, with interest", unit: "cUSDC", handle: shares as Hex, contract: D.lend, index: ix[0], sign: 1 });
  }
  if (has("savings")) {
    const [list, no] = await ids(D.vault, vaultAbi, "goalsOf");
    const [goals, ix] = await Promise.all([each<{ shares: Hex; target: Hex }>(list, D.vault, vaultAbi, "goal"), client.readContract({ address: D.lend, abi: lendAbi, functionName: "indexes" })]);
    goals.forEach((g, i) => {
      out.push({ group: "savings", item: `Goal ${no(i)} saved`, detail: "Cipher Vault, with interest", unit: "cUSDC", handle: g.shares, contract: D.vault, index: ix[0], sign: 1 });
      out.push({ group: "savings", item: `Goal ${no(i)} target`, detail: "Cipher Vault", unit: "cUSDC", handle: g.target, contract: D.vault });
    });
  }
  if (has("agreements")) {
    const [[inv, invNo], [esc, escNo]] = await Promise.all([ids(D.pay, payAbi, "invoicesOf"), ids(D.pay, payAbi, "escrowsOf")]);
    const [invoices, escrows] = await Promise.all([
      each<{ payee: string; payer: string; token: string; createdAt: number; cancelled: boolean; attempted: boolean; amount: Hex; paid: Hex }>(inv, D.pay, payAbi, "invoice"),
      each<{ payer: string; payee: string; token: string; state: number; amount: Hex }>(esc, D.pay, payAbi, "escrow"),
    ]);
    invoices.forEach((v, i) => {
      const mine = same(v.payee, me), unit = assetByToken(v.token)?.symbol ?? "", detail = `${mine ? "To collect from" : "To pay to"} ${short(mine ? v.payer : v.payee)}${v.cancelled ? ", cancelled" : ""}`;
      out.push({ group: "agreements", item: `Invoice ${invNo(i)}`, detail, at: v.createdAt, unit, handle: v.amount, contract: D.pay });
      if (v.attempted) out.push({ group: "agreements", item: `Invoice ${invNo(i)} paid`, detail, at: v.createdAt, unit, handle: v.paid, contract: D.pay });
    });
    escrows.forEach((e, i) => {
      if (!same(e.payer, me) && !same(e.payee, me)) return; // a referee can't read the amount
      const pays = same(e.payer, me);
      out.push({ group: "agreements", item: `Escrow ${escNo(i)}`, detail: `${pays ? "For" : "From"} ${short(pays ? e.payee : e.payer)}, ${["", "held", "released", "refunded"][e.state]}`, unit: assetByToken(e.token)?.symbol ?? "", handle: e.amount, contract: D.pay });
    });
    if (extras) {
      const [ln, [sl, saleNo]] = await Promise.all([all(D.loans, loansAbi, "loansOf"), ids(D.sale, saleAbi, "salesOf")]);
      const [loans, bids, sales] = await Promise.all([
        each<{ lender: string; borrower: string; token: string; createdAt: number; state: number; principal: Hex; owed: Hex; paid: Hex }>(ln, D.loans, loansAbi, "loan"),
        each<{ number: number; claimed: boolean; amount: Hex }>(sl, D.sale, saleAbi, "bidOf", (id) => [id, me]),
        each<{ payToken: string; createdAt: number }>(sl, D.sale, saleAbi, "sale"),
      ]);
      const loanNo = loanNumbers(loans.map((l) => l.lender), me);
      loans.map((l, i) => ({ ...l, n: loanNo[i] })).slice(-LAST).reverse().forEach((l) => {
        const lends = same(l.lender, me), unit = assetByToken(l.token)?.symbol ?? "", who = `${lends ? "To" : "From"} ${short(lends ? l.borrower : l.lender)}`, row = { group: "agreements" as const, at: l.createdAt, unit, contract: D.pay }, name = `Loan ${l.n} ${lends ? "given" : "taken"}`;
        if (l.state === 1) out.push({ ...row, item: `${name}, not accepted yet`, detail: who, handle: l.principal });
        if (l.state !== 2) return;
        out.push({ ...row, item: name, detail: who, handle: l.principal }, { ...row, item: `${name}, to pay back`, detail: who, handle: l.owed }, { ...row, item: `${name}, paid back`, detail: who, handle: l.paid });
      });
      bids.forEach((b, i) => { if (b.number) out.push({ group: "agreements", item: `Bid in sale ${saleNo(i)}`, detail: b.claimed ? "Finished" : "Held by the sale", at: sales[i].createdAt, unit: assetByToken(sales[i].payToken)?.symbol ?? "", handle: b.amount, contract: D.pay }); });
      const [tm, teamNo] = await ids(D.treasury, treasuryAbi, "teamsOf"), teams = await each<{ name: string; members: readonly string[] }>(tm, D.treasury, treasuryAbi, "team");
      const pots = await Promise.all(ASSETS.map((t) => each<{ balance: Hex }>(tm, D.treasury, treasuryAbi, "pot", (id) => [id, t.token])));
      teams.forEach((t, i) => ASSETS.forEach((a, k) => { if (!/^0x0*$/.test(pots[k][i].balance)) out.push({ group: "agreements", item: `Team ${teamNo(i)} holds`, detail: `${t.name}, shared by ${t.members.length} members`, unit: a.symbol, handle: pots[k][i].balance, contract: D.pay }); }));
    }
    if (hasPayroll) {
      const [[run, runNo], [job, jobNo]] = await Promise.all([ids(D.payroll, payrollAbi, "payrollsOf"), ids(D.payroll, payrollAbi, "jobsOf")]), both = [...run, ...job];
      const plans = await each<{ admin: string; token: string }>(both, D.payroll, payrollAbi, "payroll"), lists = await each<readonly Address[]>(run, D.payroll, payrollAbi, "listOf");
      const who = both.flatMap((id, i) => (i < run.length ? lists[i].map((w) => ({ id, i, w })) : [{ id, i, w: me }])).slice(0, 200);
      const ask = (functionName: string) => client.multicall({ allowFailure: false, contracts: who.map(({ id, w }) => ({ address: D.payroll, abi: payrollAbi, functionName, args: [id, w] })) as never });
      const [people, pays] = who.length ? ((await Promise.all([ask("person"), ask("paymentsOf")])) as [{ active: boolean; usual: Hex }[], { run: number; at: number; paid: Hex }[][]]) : [[], []];
      who.forEach(({ i, w }, k) => {
        const mine = i < run.length, unit = assetByToken(plans[i].token)?.symbol ?? "", item = mine ? `Payroll ${runNo(i)}` : `Pay ${jobNo(i - run.length)}`, detail = mine ? `To ${short(w)}` : `From ${short(plans[i].admin)}`, row = { group: "agreements" as const, unit, contract: D.pay };
        if (people[k].active) out.push({ ...row, item: `${item}, usual amount`, detail, handle: people[k].usual });
        pays[k].slice(-12).reverse().forEach((p) => out.push({ ...row, item: `${item}, run ${p.run}`, detail, at: Number(p.at), handle: p.paid }));
      });
    }
    if (hasLaunch) {
      const coins = (await all(D.launch, launchAbi, "coinsOf")).slice(-LAST).reverse(), about = await each<{ token: Address; money: string }>(coins, D.launch, launchAbi, "coin");
      const [names, held, rounds] = await Promise.all([
        client.multicall({ allowFailure: false, contracts: about.map((c) => ({ address: c.token, abi: coinAbi, functionName: "symbol" }) as const) }),
        client.multicall({ allowFailure: false, contracts: about.map((c) => ({ address: c.token, abi: coinAbi, functionName: "confidentialBalanceOf", args: [me] }) as const) }),
        each<readonly number[]>(coins, D.launch, launchAbi, "roundsOf", (id) => [id, me]),
      ]);
      const open = coins.flatMap((id, i) => rounds[i].slice(-5).map((n) => ({ id, i, n })));
      const orders = open.length ? ((await client.multicall({ allowFailure: false, contracts: open.map(({ id, n }) => ({ address: D.launch, abi: launchAbi, functionName: "orderOf", args: [id, n, me] }) as const) })) as { placed: boolean; paid: boolean; money: Hex; tokens: Hex }[]) : [];
      about.forEach((c, i) => out.push({ group: "agreements", item: `${names[i]} balance`, detail: `Launched token ${short(c.token)}`, unit: names[i], handle: held[i] as Hex, contract: D.pay }));
      orders.forEach((o, k) => {
        if (!o.placed || o.paid) return; // once paid, it is in the balances
        const { i, n } = open[k], row = { group: "agreements" as const, item: `${names[i]}, ${n ? `round ${n}` : "launch"}`, contract: D.pay };
        out.push({ ...row, detail: "Money in your order", unit: assetByToken(about[i].money)?.symbol ?? "", handle: o.money });
        if (n) out.push({ ...row, detail: "Tokens in your order", unit: names[i], handle: o.tokens });
      });
    }
  }
  return out;
}

/** Gathers, decrypts through `read` and scales. A value Zama couldn't return stays empty instead of becoming a zero. */
export async function open(client: PublicClient, owner: Address, groups: GroupKey[], read: Read): Promise<Book> {
  const [lines, price] = await Promise.all([gather(client, owner, groups), client.readContract({ address: D.oracle, abi: oracleAbi, functionName: "price", args: [D.cBNB] }).catch(() => undefined)]);
  const locked = lines.filter((l) => l.handle && l.contract), got: (bigint | undefined)[] = [];
  for (let i = 0; i < locked.length; i += 30) got.push(...(await read(locked.slice(i, i + 30).map((l) => ({ handle: l.handle!, contract: l.contract! }))))); // Zama takes 32 amounts at a time
  locked.forEach((l, i) => { const v = got[i]; l.value = v === undefined ? undefined : l.index ? (v * l.index + (l.up ? RAY - 1n : 0n)) / RAY : v; });
  return { owner, at: Math.floor(Date.now() / 1000), price, lines, missing: lines.filter((l) => l.value === undefined).length };
}
const KNOWN = new Set(ASSETS.flatMap((a) => [a.symbol, a.publicSymbol]));
/** Launched tokens have no dollar price, whatever their name says. */
export const usdOf = (l: Line, price?: bigint) => (l.value === undefined || !KNOWN.has(l.unit) ? undefined : /BNB/.test(l.unit) ? (price ? worth(l.value, price) : undefined) : l.value);
/** What the wallet owns minus what it owes to the pool. Undefined when any part is missing. */
export function net(b: Book): bigint | undefined {
  let sum = 0n;
  for (const l of b.lines) if (l.sign) { const v = usdOf(l, b.price); if (v === undefined) return undefined; sum += v * BigInt(l.sign); }
  return sum;
}
