// Runs the flagship journey against real contracts: Alice borrows privately, proves it to a verifier, and strangers are refused.
//   node scripts/live.mjs          BNB testnet, real decryption, writes docs/hackathon/TESTNET_EVIDENCE.md
//   FORK=http://127.0.0.1:8597 node scripts/live.mjs   local fork, real relayer proofs, decryption skipped (Zama can't see a fork)
import { writeFileSync } from "node:fs";
import { formatEther, keccak256, parseEther, parseEventLogs, toHex, zeroAddress } from "viem";
import { A, D, FORK, actor, check, checks, event, fund, journal, log, moved, pub, read, refused, root, say, usd, wait } from "./actors.mjs";

const [alice, bob, verifier, stranger] = ["alice", "bob", "verifier", "stranger"].map(actor);
await fund([[alice, "0.003"], [bob, "0.001"], [verifier, "0.0002"], [stranger, "0.0004"]]);
const until = Math.floor(Date.now() / 1000) + 7 * 86400;
const claim = async (a) => { if (journal[`${a.name}: claim test tokens`] || Number(await read(D.faucet, "faucet", "nextClaimAt", [a.address])) <= Date.now() / 1000) await a.send("claim test tokens", D.faucet, "faucet", "claim"); };
const shield = async (a, under, token, amount, name) => { await a.send(`approve ${name}`, under, "erc20", "approve", [token, amount]); await a.send(`shield ${name}`, token, "token", "wrap", [a.address, amount]); };

// 1. Both sides prepare at once.
const supplied = (async () => {
  await claim(bob); await shield(bob, D.USDC, D.cUSDC, usd(4000), "USDCMock");
  await bob.send("allow lending", D.cUSDC, "token", "setOperator", [D.lend, until]);
  await bob.send("supply encrypted cUSDC", D.lend, "lend", "supply", () => bob.enc(D.lend, usd(3000)));
  return event(await bob.send("create encrypted invoice", D.pay, "pay", "createInvoice", async () => [alice.address, D.cUSDC, 0, keccak256(toHex("demo")), ...(await bob.enc(D.pay, usd(10)))]), "pay", "InvoiceCreated").id;
})();
const encs = { dep: () => alice.enc(D.margin, usd(4)), bor: () => alice.enc(D.lend, usd(500)), over: () => alice.enc(D.lend, usd(9000)), tx: () => alice.enc(D.cUSDC, usd(25)), swap: () => alice.enc(D.swap, usd(100), 1n), goal: () => alice.enc(D.vault, usd(40)), save: () => alice.enc(D.vault, usd(50)), pilot: () => alice.enc(D.pilot, usd(20), usd(60)), un: () => alice.enc(D.cUSDC, usd(5)) };
supplied.catch(() => {}); // surfaced where awaited
await claim(alice); await shield(alice, D.tBNB, D.cBNB, parseEther("5"), "tBNBx");
await alice.send("allow collateral", D.cBNB, "token", "setOperator", [D.margin, until]);
await alice.send("deposit encrypted collateral", D.margin, "margin", "deposit", encs.dep);
const invoiceId = await supplied;

// 2. A private loan, then one that is over the limit.
const b1 = await alice.send("borrow encrypted cUSDC", D.lend, "lend", "borrow", encs.bor);
const b2 = await alice.send("try to borrow over the limit", D.lend, "lend", "borrow", encs.over);

// 3. Passport.
const ttl = 86400;
const passId = event(await alice.send("issue Passport to the verifier", D.passport, "passport", "issue", [verifier.address, 3n, ttl]), "passport", "Issued").id;
const noId = event(await alice.send("issue a Passport she fails", D.passport, "passport", "issue", [bob.address, 2n, ttl]), "passport", "Issued").id;
const goneId = event(await alice.send("issue a Passport to revoke", D.passport, "passport", "issue", [stranger.address, 0n, ttl]), "passport", "Issued").id;
await alice.send("revoke it before it is opened", D.passport, "passport", "revoke", [goneId]);
const primeId = event(await alice.send("issue Prime to the swap", D.passport, "passport", "issue", [D.swap, 6n, ttl]), "passport", "Issued").id;
await Promise.all([verifier.send("open the Passport", D.passport, "passport", "open", [passId]), bob.send("open the failing Passport", D.passport, "passport", "open", [noId])]);
await refused("Stranger opens someone else's Passport", () => stranger.send("open", D.passport, "passport", "open", [passId]));
await refused("Stranger opens a revoked Passport", () => stranger.send("open", D.passport, "passport", "open", [goneId]));

// 4. The rest of the suite on the same private balance.
for (const [s, n] of [[D.swap, "swap"], [D.pay, "payments"], [D.vault, "vault"], [D.pilot, "strategies"]]) await alice.send(`allow ${n}`, D.cUSDC, "token", "setOperator", [s, until]);
const tr = await alice.send("send encrypted payment to Bob", D.cUSDC, "token", "confidentialTransfer", async () => [bob.address, ...(await encs.tx())]);
const swapId = event(await alice.send("swap with Prime attached", D.swap, "swap", "swap", async () => [D.cUSDC, D.cBNB, ...(await encs.swap()), Math.floor(Date.now() / 1000) + 600, primeId]), "swap", "Swapped").id;
await alice.send("pay the invoice", D.pay, "pay", "payInvoice", [invoiceId]);
const goalId = event(await alice.send("create encrypted goal", D.vault, "vault", "createGoal", async () => [1, 0, ...(await encs.goal())]), "vault", "GoalCreated").id;
await alice.send("save to the goal", D.vault, "vault", "deposit", async () => [goalId, ...(await encs.save())]);
await alice.send("check the goal", D.vault, "vault", "checkGoal", [goalId]);
const mandateId = event(await alice.send("approve a repay strategy", D.pilot, "pilot", "create", async () => [0, 604800, until, 0n, zeroAddress, ...(await encs.pilot())]), "pilot", "MandateCreated").id;
await stranger.send("run Alice's strategy as keeper", D.pilot, "pilot", "run", [mandateId]);
const unId = event(await alice.send("request unshield", D.cUSDC, "token", "unwrap", async () => [alice.address, alice.address, ...(await encs.un())]), "token", "UnwrapRequested").unwrapRequestId;

// 5. What each person can and cannot read.
const col = await read(D.margin, "margin", "collateralOf", [alice.address]);
const att = await read(D.passport, "passport", "attestation", [passId]), no = await read(D.passport, "passport", "attestation", [noId]);
const [goal, mandate, receipt, invoice] = await Promise.all([read(D.vault, "vault", "goal", [goalId]), read(D.pilot, "pilot", "mandate", [mandateId]), read(D.swap, "swap", "receipt", [swapId]), read(D.pay, "pay", "invoice", [invoiceId])]);
await check("Alice reads her collateral (ctBNB, 6 decimals)", () => alice.dec(col, D.margin), (v) => typeof v === "bigint" && v >= usd(4));
await Promise.all([
  check("Alice's loan paid out", () => alice.dec(moved(b1, D.cUSDC, D.lend), D.cUSDC), usd(500)),
  check("Over-limit loan confirmed but moved", () => alice.dec(moved(b2, D.cUSDC, D.lend), D.cUSDC), 0n),
  check("Verifier reads the Passport answer (1 = yes)", () => verifier.dec(att.result, D.passport), 1n),
  check("Bob reads the failing Passport answer (0 = no)", () => bob.dec(no.result, D.passport), 0n),
  check("Bob reads the payment he received", () => bob.dec(moved(tr, D.cUSDC, alice.address), D.cUSDC), usd(25)),
  check("Swap filled for Alice", () => alice.dec(receipt.paid, D.swap), usd(100)),
  check("Invoice settled (1 = paid in full)", () => alice.dec(invoice.settled, D.pay), 1n),
  check("Savings goal reached (1 = yes)", () => alice.dec(goal.reached, D.vault), 1n),
  check("Strategy repaid", () => alice.dec(mandate.lastMoved, D.pilot), usd(20)),
]);
if (!FORK) {
  // Alice has just read this same value, so it exists and is ready: a failure here is a refusal, not a delay.
  await Promise.all([
    ...[[alice, true], [verifier, false], [stranger, false]].map(([a, want]) => check(`Zama's on-chain access list lets ${a.name} read Alice's collateral`, () => pub.readContract({ address: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36", abi: [{ type: "function", name: "persistAllowed", stateMutability: "view", inputs: [{ type: "bytes32" }, { type: "address" }], outputs: [{ type: "bool" }] }], functionName: "persistAllowed", args: [col, a.address] }), want)),
    refused("Verifier decrypts Alice's collateral", () => verifier.dec(col, D.margin, 1)),
    refused("Stranger decrypts Alice's collateral", () => stranger.dec(col, D.margin, 1)),
    refused("Stranger decrypts the Passport answer", () => stranger.dec(att.result, D.passport, 1)),
  ]);
  const open = async (h) => { for (let i = 1; ; i++) try { return await alice.sdk.decryption.decryptPublicValues([h]); } catch (e) { if (i > 15) throw e; await wait(5_000); } };
  const r = await open(unId);
  // Anyone may finish an unshield, and a public relayer often does it first. The proof fixes the amount and the recipient either way.
  const requester = () => read(D.cUSDC, "token", "unwrapRequester", [unId]);
  if (BigInt(await requester()) !== 0n) try { await alice.send("finish unshield with KMS proof", D.cUSDC, "token", "finalizeUnwrap", [unId, r.clearValues[unId], r.decryptionProof]); } catch (e) { if (BigInt(await requester()) !== 0n) throw e; }
  const from = BigInt(log.find((l) => l.label === "request unshield").block), head = await pub.getBlockNumber();
  const done = parseEventLogs({ abi: A.token, eventName: "UnwrapFinalized", logs: await pub.getLogs({ address: D.cUSDC, fromBlock: from, toBlock: head < from + 9_000n ? head : from + 9_000n }) }).find((l) => l.args.unwrapRequestId === unId);
  if (!log.some((l) => l.hash === done.transactionHash)) { const rc = await pub.getTransactionReceipt({ hash: done.transactionHash }); log.push({ actor: "public relayer", label: "finish Alice's unshield with KMS proof", hash: done.transactionHash, block: Number(rc.blockNumber), gas: Number(rc.gasUsed) }); say(`public relayer ${rc.from}: finished Alice's unshield`); }
  await check("Unshield paid out to Alice", async () => done.args.receiver, alice.address);
  await check("Unshielded amount", async () => done.args.cleartextAmount, usd(5));
  if (journal["bob: measure pool usage under encryption"] || Date.now() / 1000 > Number(await read(D.lend, "lend", "pokedAt")) + 600) {
    await bob.send("measure pool usage under encryption", D.lend, "lend", "requestBand");
    const h = event(await pub.getTransactionReceipt({ hash: log.at(-1).hash }), "lend", "BandRequested").handle, b = await open(h);
    await bob.send("set the rate with KMS proof", D.lend, "lend", "settleBand", [Number(b.clearValues[h]), b.decryptionProof]);
    await check("Pool usage band, 0 to 5", async () => await read(D.lend, "lend", "band"), (v) => v <= 5n);
  } else say("SKIP  usage band: the contract allows one update every 10 minutes");
}
const bad = checks.filter((c) => !c.pass).length;
say(`${log.length} transactions, ${checks.length - bad} checks passed, ${bad} failed${FORK ? " (fork: decryption checks skipped)" : ""}`);
if (!FORK) {
  const people = [alice, bob, verifier, stranger].map((a) => `| ${a.name} | [${a.address}](https://testnet.bscscan.com/address/${a.address}) |`).join("\n");
  writeFileSync(`${root}docs/hackathon/TESTNET_EVIDENCE.md`, `# Testnet evidence\n\nWritten by apps/web/scripts/live.mjs on ${new Date().toISOString()}. Chain 97, real Zama coprocessor and KMS.\n\n**${checks.length - bad} checks passed, ${bad} failed.** Amounts are raw values with 6 decimals, so 500000000 is 500.\n\n| Check | Result | |\n|---|---|---|\n${checks.map((c) => `| ${c.what} | ${c.got} | ${c.pass ? "pass" : "FAIL"} |`).join("\n")}\n\n## Test wallets\n\n| Who | Address |\n|---|---|\n${people}\n\n## Transactions\n\n| Who | Action | Block | Gas | Transaction |\n|---|---|---|---|---|\n${log.map((l) => `| ${l.actor} | ${l.label} | ${l.block} | ${l.gas} | [${l.hash.slice(0, 12)}…](https://testnet.bscscan.com/tx/${l.hash}) |`).join("\n")}\n`);
  say("evidence written; gas left: " + formatEther(await pub.getBalance({ address: alice.address })) + " (alice)");
}
process.exit(bad ? 1 : 0);
