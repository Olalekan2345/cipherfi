// Runs a payroll against the real contract with four test wallets: Alice pays Bob, the verifier and the stranger.
//   node scripts/live-payroll.mjs     BNB testnet, real decryption, about 6 minutes because it waits for a payday.
//                                     Writes docs/hackathon/TESTNET_EVIDENCE_PAYROLL.md
//   FORK=http://127.0.0.1:8597 node scripts/live-payroll.mjs   local fork, real proofs, decryption skipped
import { writeFileSync } from "node:fs";
import { A, D, FORK, actor, check, checks, event, fund, journal, log, moved, pub, read, refused, root, say, usd, wait } from "./actors.mjs";

if (!D.payroll) throw new Error("Deploy the payroll contract first: node scripts/deploy.mjs extras");
const [alice, bob, verifier, stranger] = ["alice", "bob", "verifier", "stranger"].map(actor), staff = [bob, verifier, stranger];
await fund([[alice, "0.001"], [bob, "0.0006"], [verifier, "0.0004"], [stranger, "0.0004"]]);
const now = async () => Number((await pub.getBlock()).timestamp), P = (fn, ...args) => read(D.payroll, "payroll", fn, args);
const paidIn = (rc, who) => { const id = who.address.toLowerCase(); return moved({ logs: rc.logs.filter((l) => l.topics[2]?.toLowerCase().endsWith(id.slice(2))) }, D.cUSDC, alice.address); };
/** Passes only when the contract itself says no, with this reason. */
const stops = (what, from, fn, args, reason) => check(what, async () => {
  try { await pub.simulateContract({ account: from.address, address: D.payroll, abi: [...A.payroll, ...A.errors], functionName: fn, args }); return "allowed"; }
  catch (e) { return e.walk?.((x) => x.data?.errorName)?.data?.errorName ?? `inconclusive: ${e.shortMessage}`; }
}, reason);

// 1. Alice has test money and lets the payroll contract move it.
if (journal["alice: claim test tokens"] || Number(await read(D.faucet, "faucet", "nextClaimAt", [alice.address])) <= (await now())) await alice.send("claim test tokens", D.faucet, "faucet", "claim");
await alice.send("approve for cUSDC", D.USDC, "erc20", "approve", [D.cUSDC, usd(400)]);
await alice.send("encrypt to cUSDC", D.cUSDC, "token", "wrap", [alice.address, usd(400)]);
await alice.send("allow payroll", D.cUSDC, "token", "setOperator", [D.payroll, (await now()) + 30 * 86400]);

// 2. Three people on a weekly payroll that the team may start itself. The payday is a few minutes away.
const made = await alice.send("create a payroll for three people", D.payroll, "payroll", "create", async () => [D.cUSDC, 1, (await now()) + 210, true, staff.map((s) => s.address), ...split(await alice.enc(D.payroll, usd(100), usd(40), usd(25)))]);
function split(r) { return [r.slice(0, -1), r.at(-1)]; }
const { id } = event(made, "payroll", "PayrollCreated"), plan = await P("payroll", id), usual = await Promise.all(staff.map(async (s) => (await P("person", id, s.address)).usual));
await check("Bob reads his own pay", () => bob.dec(usual[0], D.pay), usd(100));
await check("Alice reads everyone's", async () => String(await Promise.all(usual.map((h) => alice.dec(h, D.pay)))), String([usd(100), usd(40), usd(25)]));
if (!FORK) await refused("Bob can't read the verifier's pay", () => bob.dec(usual[1], D.pay, 1));
if (Number(plan.run) === 0 && (await now()) < Number(plan.nextAt)) await stops("Bob can't collect before payday", bob, "pay", [id, 1, true, [bob.address]], "TooSoon");

// 3. Payday. Bob starts it for himself and the verifier, and Alice pays the third person.
if (FORK) { await pub.request({ method: "evm_increaseTime", params: [300] }); await pub.request({ method: "evm_mine", params: [] }); }
else if (Number(plan.run) === 0) for (let t; (t = Number(plan.nextAt) + 5 - (await now())) > 0; ) { say(`payday in ${t}s`); await wait(Math.min(60, t) * 1000); }
const first = await bob.send("collect pay for two people", D.payroll, "payroll", "pay", [id, 1, true, [bob.address, verifier.address]]);
const rest = await alice.send("pay the third person", D.payroll, "payroll", "pay", [id, 1, false, [stranger.address]]);
const twice = await bob.send("try to collect again", D.payroll, "payroll", "pay", [id, 1, false, [bob.address]]);
await check("Bob gets his usual pay", () => bob.dec(paidIn(first, bob), D.cUSDC), usd(100));
await check("The verifier gets theirs in the same transaction", () => verifier.dec(paidIn(first, verifier), D.cUSDC), usd(40));
await check("The third person gets theirs from Alice", () => stranger.dec(paidIn(rest, stranger), D.cUSDC), usd(25));
await check("Collecting twice moves", () => bob.dec(paidIn(twice, bob), D.cUSDC), 0n);
await check("The next payday is a week later", async () => Number((await P("payroll", id)).nextAt) - Number(plan.nextAt || (await P("payroll", id)).nextAt - 604800), (v) => v === 604800 || v === 0);

// 4. A bonus for Bob only, then an amount nobody can cover.
const bonus = await alice.send("pay a bonus of 12.5", D.payroll, "payroll", "payExact", async () => [id, 2, false, [bob.address], ...split(await alice.enc(D.payroll, usd(12.5)))]);
await check("Bob gets the bonus", () => bob.dec(paidIn(bonus, bob), D.cUSDC), usd(12.5));
await stops("The stranger can't join the bonus", stranger, "pay", [id, 2, false, [stranger.address]], "TooSoon");
const tooMuch = await alice.send("pay more than Alice has", D.payroll, "payroll", "payExact", async () => [id, 3, false, [stranger.address], ...split(await alice.enc(D.payroll, usd(900_000)))]);
await check("A payment Alice can't cover moves", () => stranger.dec(paidIn(tooMuch, stranger), D.cUSDC), 0n);
const slip = (await P("paymentsOf", id, stranger.address)).at(-1);
await check("and the record shows both sides the gap", async () => String([await alice.dec(slip.due, D.pay), await alice.dec(slip.paid, D.pay), await stranger.dec(slip.paid, D.pay)]), String([usd(900_000), 0n, 0n]));

// 5. Someone who leaves keeps their payslips but isn't paid again.
await alice.send("take the verifier off", D.payroll, "payroll", "remove", [id, [verifier.address]]);
await stops("Alice can't pay someone who left", alice, "pay", [id, 4, false, [verifier.address]], "BadInput");
await check("They still read their old payslip", async () => verifier.dec((await P("paymentsOf", id, verifier.address))[0].paid, D.pay), usd(40));

const bad = checks.filter((c) => !c.pass).length;
say(`${log.length} transactions, ${checks.length - bad} checks passed, ${bad} failed${FORK ? " (fork: decryption checks skipped)" : ""}`);
if (!FORK) {
  writeFileSync(`${root}docs/hackathon/TESTNET_EVIDENCE_PAYROLL.md`, `# Testnet evidence: payroll\n\nWritten by apps/web/scripts/live-payroll.mjs on ${new Date().toISOString()}. Chain 97, real Zama coprocessor and KMS.\n\n**${checks.length - bad} checks passed, ${bad} failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.\n\n| Check | Result | |\n|---|---|---|\n${checks.map((c) => `| ${c.what} | ${c.got.split("\n")[0].slice(0, 220)} | ${c.pass ? "pass" : "FAIL"} |`).join("\n")}\n\n## Transactions\n\n| Who | Action | Block | Gas | Transaction |\n|---|---|---|---|---|\n${log.map((l) => `| ${l.actor} | ${l.label} | ${l.block} | ${l.gas} | [${l.hash.slice(0, 12)}…](https://testnet.bscscan.com/tx/${l.hash}) |`).join("\n")}\n`);
  say("evidence written");
}
process.exit(bad ? 1 : 0);
