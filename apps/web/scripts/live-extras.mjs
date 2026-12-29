// Runs loans, sealed sales, the team treasury and view access against real contracts, with four test wallets.
//   node scripts/live-extras.mjs     BNB testnet, real decryption, about 12 minutes because a sale lasts at least 10.
//                                    Writes docs/hackathon/TESTNET_EVIDENCE_NEW_FEATURES.md
//   FORK=http://127.0.0.1:8597 node scripts/live-extras.mjs   local fork, real proofs, decryption skipped
import { writeFileSync } from "node:fs";
import { encodeFunctionData, parseAbi, parseEther, zeroHash } from "viem";
import { A, D, FORK, actor, check, checks, event, fund, journal, log, moved, pub, read, root, say, usd, wait } from "./actors.mjs";

if (!D.loans) throw new Error("Deploy the new contracts first: node scripts/deploy.mjs extras");
const ACL = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";
A.acl = parseAbi(["function delegateForUserDecryption(address delegate, address contractAddress, uint64 expirationDate)", "function revokeDelegationForUserDecryption(address delegate, address contractAddress)", "function multicall(bytes[] data) returns (bytes[] results)", "function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) view returns (uint64)"]);
const [alice, bob, verifier, stranger] = ["alice", "bob", "verifier", "stranger"].map(actor);
await fund([[alice, "0.0025"], [bob, "0.002"], [stranger, "0.0015"], [verifier, "0.0003"]]);
const now = () => Math.floor(Date.now() / 1000), until = now() + 7 * 86400;
const get = async (a, asset, amount) => {
  if (journal[`${a.name}: claim test tokens`] || Number(await read(D.faucet, "faucet", "nextClaimAt", [a.address])) <= now()) await a.send("claim test tokens", D.faucet, "faucet", "claim");
  const [open, sealed] = asset === "cUSDC" ? [D.USDC, D.cUSDC] : [D.tBNB, D.cBNB];
  await a.send(`approve for ${asset}`, open, "erc20", "approve", [sealed, amount]);
  await a.send(`encrypt to ${asset}`, sealed, "token", "wrap", [a.address, amount]);
};
const allow = (a, token, who, name) => a.send(`allow ${name}`, token, "token", "setOperator", [who, until]);

// 1. Everyone gets encrypted test tokens. On a fork Alice also needs the collateral she already has on testnet.
await Promise.all([get(bob, "cUSDC", usd(400)), get(stranger, "cUSDC", usd(100)), (async () => { await get(alice, "cUSDC", usd(200)); await get(alice, "ctBNB", parseEther(FORK ? "5" : "1")); })()]);
if (FORK) { await allow(alice, D.cBNB, D.margin, "collateral"); await alice.send("deposit collateral", D.margin, "margin", "deposit", () => alice.enc(D.margin, usd(4))); }
await Promise.all([
  (async () => { await allow(bob, D.cUSDC, D.loans, "loans"); await allow(bob, D.cUSDC, D.sale, "sales"); })(),
  (async () => { await allow(alice, D.cUSDC, D.loans, "loans"); await allow(alice, D.cUSDC, D.treasury, "treasury"); await allow(alice, D.cBNB, D.sale, "sales"); })(),
  allow(stranger, D.cUSDC, D.sale, "sales"),
]);

// 2. A sale opens first, because it needs 10 minutes.
const saleId = event(await alice.send("start a sale of 0.5 ctBNB", D.sale, "sale", "open", async () => [D.cBNB, D.cUSDC, 600, 0, ...(await alice.enc(D.sale, usd(0.5), usd(10)))]), "sale", "Opened").id;
await bob.send("bid 30", D.sale, "sale", "bid", async () => [saleId, 0n, ...(await bob.enc(D.sale, usd(30)))]);
await stranger.send("bid 20", D.sale, "sale", "bid", async () => [saleId, 0n, ...(await stranger.enc(D.sale, usd(20)))]);
await stranger.send("raise the bid by 5", D.sale, "sale", "bid", async () => [saleId, 0n, ...(await stranger.enc(D.sale, usd(5)))]);

// 3. Two loans: Alice qualifies, the stranger doesn't. On chain both look the same.
const offer = async (to, policy, give, back) => event(await bob.send(`offer ${to.name} a loan`, D.loans, "loans", "offer", async () => [to.address, D.cUSDC, policy, 7 * 86400, ...(await bob.enc(D.loans, usd(give), usd(back)))]), "loans", "Offered").id;
const yesLoan = await offer(alice, 3, 100, 105), noLoan = await offer(stranger, 0, 50, 52);
const accept = async (a, id, policy) => a.send("accept the loan", D.loans, "loans", "accept", [id, event(await a.send("answer with Passport", D.passport, "passport", "issue", [D.loans, policy, 3600]), "passport", "Issued").id]);
const [gotYes, gotNo] = await Promise.all([accept(alice, yesLoan, 3n), accept(stranger, noLoan, 0n)]);
const repaid = await alice.send("pay back more than is owed", D.loans, "loans", "repay", async () => [yesLoan, ...(await alice.enc(D.loans, usd(150)))]);

// 4. A team of two with a hidden budget.
const team = event(await alice.send("create a team of two", D.treasury, "treasury", "create", ["Studio", [alice.address, bob.address], 2]), "treasury", "TeamCreated").teamId;
await alice.send("add 60 to the team", D.treasury, "treasury", "fund", async () => [team, D.cUSDC, ...(await alice.enc(D.treasury, usd(60)))]);
const propose = async (label, fn, args) => event(await alice.send(label, D.treasury, "treasury", fn, args), "treasury", "Proposed").id;
const budget = await propose("propose a budget of 30", "proposeBudget", async () => [team, D.cUSDC, ...(await alice.enc(D.treasury, usd(30)))]);
await bob.send("approve the budget", D.treasury, "treasury", "approve", [budget]);
const pay = await propose("propose paying 25", "proposePayment", async () => [team, D.cUSDC, stranger.address, zeroHash, ...(await alice.enc(D.treasury, usd(25)))]);
await check("Nothing left the team on one approval (1 = still open)", async () => Number((await read(D.treasury, "treasury", "proposal", [pay])).state), 1);
const paid = await bob.send("approve the payment", D.treasury, "treasury", "approve", [pay]);
const extra = await propose("propose paying 10 more", "proposePayment", async () => [team, D.cUSDC, stranger.address, zeroHash, ...(await alice.enc(D.treasury, usd(10)))]);
const blocked = await bob.send("approve a payment over the budget", D.treasury, "treasury", "approve", [extra]);

// 5. Alice lets the verifier read two contracts, then stops.
const both = (fn, ...more) => [[D.cUSDC, D.margin].map((c) => encodeFunctionData({ abi: A.acl, functionName: fn, args: [verifier.address, c, ...more] }))];
await alice.send("share read access", ACL, "acl", "multicall", both("delegateForUserDecryption", BigInt(now() + 86400)));
const col = await read(D.margin, "margin", "collateralOf", [alice.address]), loan = await read(D.loans, "loans", "loan", [yesLoan]);
let permit;
const peek = async (handle, contract, tries = 12) => {
  for (let i = 1; ; i++) try {
    permit ??= verifier.sdk.permits.grantDelegationPermit(alice.address, [D.cUSDC, D.margin]);
    await permit;
    return BigInt((await verifier.sdk.decryption.delegatedDecryptValues([{ encryptedValue: handle, contractAddress: contract }], alice.address))[handle]);
  } catch (e) { permit = undefined; if (i >= tries) throw e; await wait(6_000); }
};
const no = (v) => typeof v === "string" && /delegat|not authorized|not allowed/i.test(v);
await check("Verifier reads Alice's collateral with her permission", async () => (await peek(col, D.margin)) === (await alice.dec(col, D.margin)), true);
await check("Verifier can't read her loan, which she didn't share", () => peek(loan.principal, D.pay, 1), no);
if (FORK) await pub.request({ method: "evm_mine", params: [] }); // Zama refuses two changes in one block
await alice.send("end read access", ACL, "acl", "multicall", both("revokeDelegationForUserDecryption"));
await check("The access list says it ended (0 = none)", () => pub.readContract({ address: ACL, abi: A.acl, functionName: "getUserDecryptionDelegationExpirationDate", args: [alice.address, verifier.address, D.margin] }), 0n);
if (!FORK) { await wait(45_000); permit = undefined; }
await check("Verifier can't read after it ended", () => peek(col, D.margin, 1), no);

// 6. The sale ends. Winner and loser press the same button.
const { endsAt } = await read(D.sale, "sale", "sale", [saleId]);
if (FORK) { await pub.request({ method: "evm_increaseTime", params: [700] }); await pub.request({ method: "evm_mine", params: [] }); }
else while (now() < Number(endsAt) + 6) { say(`the sale ends in ${Number(endsAt) - now()}s`); await wait(Math.min(60_000, (Number(endsAt) + 7 - now()) * 1000)); }
const [won, lost, sold] = await Promise.all([bob.send("get the sale result", D.sale, "sale", "claim", [saleId]), stranger.send("get the sale result", D.sale, "sale", "claim", [saleId]), alice.send("collect the price", D.sale, "sale", "collect", [saleId])]);

const [after, pot] = await Promise.all([read(D.loans, "loans", "loan", [yesLoan]), read(D.treasury, "treasury", "pot", [team, D.cUSDC])]);
const at = (who, rc, token, from) => () => who.dec(moved(rc, token, from), token);
for (const c of [
  ["Alice's Passport says yes, so the loan arrives", at(alice, gotYes, D.cUSDC, D.loans), usd(100)],
  ["The stranger's says no, so they receive", at(stranger, gotNo, D.cUSDC, D.loans), 0n],
  ["Alice tried to pay 150, and paid only what she owed", at(alice, repaid, D.cUSDC, alice.address), usd(105)],
  ["Bob reads that the loan is paid back", () => bob.dec(after.paid, D.pay), usd(105)],
  ["Two approvals pay the team's bill", at(stranger, paid, D.cUSDC, D.treasury), usd(25)],
  ["A payment over the hidden budget moves", at(stranger, blocked, D.cUSDC, D.treasury), 0n],
  ["Bob reads what the team has left", () => bob.dec(pot.balance, D.pay), usd(35)],
  ["Highest bidder receives the tokens", at(bob, won, D.cBNB, D.sale), usd(0.5)],
  ["The other bidder gets no tokens", at(stranger, lost, D.cBNB, D.sale), 0n],
  ["and their whole bid back", at(stranger, lost, D.cUSDC, D.sale), usd(25)],
  ["Alice receives the winning price", at(alice, sold, D.cUSDC, D.sale), usd(30)],
]) await check(...c);
const bad = checks.filter((c) => !c.pass).length;
say(`${log.length} transactions, ${checks.length - bad} checks passed, ${bad} failed${FORK ? " (fork: decryption checks skipped)" : ""}`);
if (!FORK) {
  const link = (l) => `[${l.hash.slice(0, 12)}…](https://testnet.bscscan.com/tx/${l.hash})`;
  writeFileSync(`${root}docs/hackathon/TESTNET_EVIDENCE_NEW_FEATURES.md`, `# Testnet evidence: loans, sales, team treasury, view access\n\nWritten by apps/web/scripts/live-extras.mjs on ${new Date().toISOString()}. Chain 97, real Zama coprocessor and KMS.\n\n**${checks.length - bad} checks passed, ${bad} failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.\n\n| Check | Result | |\n|---|---|---|\n${checks.map((c) => `| ${c.what} | ${c.got.split("\n")[0].slice(0, 220)} | ${c.pass ? "pass" : "FAIL"} |`).join("\n")}\n\n## Transactions\n\n| Who | Action | Block | Gas | Transaction |\n|---|---|---|---|---|\n${log.map((l) => `| ${l.actor} | ${l.label} | ${l.block} | ${l.gas} | ${link(l)} |`).join("\n")}\n`);
  say("evidence written");
}
process.exit(bad ? 1 : 0);
