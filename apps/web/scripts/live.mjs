// Runs the flagship journey against real contracts: Alice borrows privately, proves it to a verifier, and strangers are refused.
//   node scripts/live.mjs          BNB testnet, real decryption, writes docs/hackathon/TESTNET_EVIDENCE.md
//   FORK=http://127.0.0.1:8597 node scripts/live.mjs   local fork, real relayer proofs, decryption skipped (Zama can't see a fork)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, encodeFunctionData, formatEther, http, keccak256, parseEther, parseEventLogs, toHex, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet as chain } from "viem/chains";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const FORK = process.env.FORK;
if (FORK && !/^http:\/\/(127\.0\.0\.1|localhost):/.test(FORK)) throw new Error("FORK must be a local node.");
const rpc = FORK ?? process.env.BNB_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const manifest = `${root}packages/contracts/deployments/${FORK ? "fork" : "97"}.json`;
if (!existsSync(manifest)) throw new Error("No deployment manifest. Deploy first (docs/deployment/BNB_TESTNET.md).");
const D = JSON.parse(readFileSync(manifest, "utf8"));
const src = readFileSync(new URL("../src/generated/abis.ts", import.meta.url), "utf8");
const A = Object.fromEntries([...src.matchAll(/export const (\w+)Abi = (\[.*\]) as const/g)].map((m) => [m[1], JSON.parse(m[2])]));
const pub = createPublicClient({ chain, transport: http(rpc, { retryCount: 4, timeout: 60_000 }) });
if ((await pub.getChainId()) !== 97) throw new Error("Not BNB testnet.");

const walletFile = `${root}.wallets/testnet.json`;
if (!FORK && !existsSync(walletFile)) throw new Error("Run scripts/wallets.mjs first.");
const keys = FORK ? {} : JSON.parse(readFileSync(walletFile, "utf8"));
const PRIVATE = [D.cUSDC, D.cBNB, D.cUSDT, D.margin, D.lend, D.vault, D.passport, D.swap, D.pay, D.pilot];
// Confirmed steps are journaled, so a rerun after a network problem continues instead of repeating them.
const journalFile = `${root}.wallets/journey-97.json`;
const journal = !FORK && existsSync(journalFile) ? JSON.parse(readFileSync(journalFile, "utf8")) : {};
const nodes = FORK ? [pub] : [pub, ...["https://bsc-testnet.drpc.org", "https://data-seed-prebsc-1-s1.bnbchain.org:8545", "https://data-seed-prebsc-2-s1.bnbchain.org:8545"].map((u) => createPublicClient({ chain, transport: http(u, { retryCount: 0, timeout: 15_000 }) }))];
/** Offers one signed transaction to several nodes. The bytes never change, so it can only ever be mined once. */
async function broadcast(raw) {
  const hash = keccak256(raw);
  for (let i = 0; ; i++) {
    const tried = await Promise.allSettled(nodes.map((n) => n.sendRawTransaction({ serializedTransaction: raw })));
    const ok = tried.some((x) => x.status === "fulfilled" || (i ? /already known|known transaction|nonce too low/i : /already known|known transaction/i).test(String(x.reason?.details ?? x.reason?.message)));
    if (ok) return hash;
    if (i >= 15) throw new Error(`No node accepted the transaction: ${tried[0].reason?.details ?? tried[0].reason?.shortMessage}`);
    await wait(4_000);
  }
}
const t0 = Date.now(), log = [], checks = [];
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s  ${s}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let queue = Promise.resolve();
function actor(name) {
  const account = privateKeyToAccount(FORK ? generatePrivateKey() : keys[name]);
  const wallet = createWalletClient({ account, chain, transport: http(rpc, { retryCount: 4, timeout: 60_000 }) });
  const sdk = new ZamaSDK(createConfig({ chains: [{ ...bscTestnet, network: rpc }], publicClient: pub, walletClient: wallet, storage: memoryStorage, relayers: { 97: node() }, telemetry: "off" }));
  const me = { name, address: account.address, wallet, sdk };
  /** `args` may be a function, so a journaled step never pays for an encryption it won't use. */
  me.send = async (label, address, abi, functionName, args = []) => {
    const key = `${name}: ${label}`;
    let hash = journal[key];
    const seen = !!hash;
    if (!hash) {
      const values = typeof args === "function" ? await args() : args;
      const call = { account, address, abi: [...A[abi], ...A.errors], functionName, args: values };
      // Public nodes sit behind a load balancer and one may lag a block, so a refusal is checked again before it counts.
      for (let i = 0; ; i++) try { await pub.simulateContract(call); break; } catch (e) { if (i >= 2) throw e; await wait(2_500); }
      const gas = ((await pub.estimateContractGas(call)) * 13n) / 10n; // see send() in src/lib/flow.ts
      const counts = await Promise.allSettled(nodes.map((n) => n.getTransactionCount({ address: account.address })));
      const nonce = Math.max(...counts.map((c) => (c.status === "fulfilled" ? c.value : 0))); // the most up-to-date node
      const request = await wallet.prepareTransactionRequest({ account, to: address, data: encodeFunctionData(call), gas, nonce });
      hash = await broadcast(await wallet.signTransaction(request));
    }
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (rc.status !== "success") throw new Error(`${label} reverted: ${hash}`);
    if (!FORK && !seen) { journal[key] = hash; writeFileSync(journalFile, JSON.stringify(journal, null, 1)); }
    log.push({ actor: name, label, hash, block: Number(rc.blockNumber), gas: Number(rc.gasUsed) });
    say(`${name}: ${label} (${rc.gasUsed} gas)${seen ? " [already confirmed]" : ""}`);
    return rc;
  };
  me.enc = (contract, ...values) => (queue = queue.catch(() => {}).then(async () => { // one proof at a time: each one saturates a core
    const r = await sdk.encrypt({ values: values.map((value) => ({ type: "euint64", value })), contractAddress: contract, userAddress: account.address });
    return [...r.encryptedValues, r.inputProof];
  }));
  // Zama computes after the block, so a fresh handle can take a few seconds.
  me.dec = async (handle, contract, tries = 12) => {
    if (BigInt(handle) === 0n) return 0n;
    for (let i = 1; ; i++) {
      try {
        me.permit ??= sdk.permits.grantPermit(PRIVATE);
        await me.permit;
        return BigInt((await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: contract }]))[handle]);
      } catch (e) { if (i >= tries) throw e; await wait(5_000); }
    }
  };
  return me;
}
const read = (address, abi, functionName, args = []) => pub.readContract({ address, abi: A[abi], functionName, args });
const usd = (n) => BigInt(Math.round(n * 1e6));
const event = (rc, abi, eventName) => parseEventLogs({ abi: A[abi], eventName, logs: rc.logs })[0].args;
const moved = (rc, token, from) => parseEventLogs({ abi: A.token, eventName: "ConfidentialTransfer", logs: rc.logs }).find((l) => l.address.toLowerCase() === token.toLowerCase() && l.args.from.toLowerCase() === from.toLowerCase()).args.amount;
async function check(what, fn, want) {
  if (FORK) return;
  let got; try { got = await fn(); } catch (e) { got = `error: ${e.shortMessage ?? e.message}`; }
  const pass = typeof want === "function" ? want(got) : got === want;
  checks.push({ what, got: String(got), pass });
  say(`${pass ? "PASS" : "FAIL"}  ${what}: ${got}`);
}
/** Passes only when the reason is a permission. A timeout or an outage proves nothing and counts as a failure. */
async function refused(what, fn) {
  let got, pass = false;
  try { await fn(); got = "allowed"; } catch (e) {
    const name = e.walk?.((x) => x.data?.errorName)?.data?.errorName;
    let text = ""; for (let c = e, i = 0; c && i < 8; c = c.cause, i++) text += ` ${c.name ?? ""} ${c.message ?? ""}`;
    pass = ["NotAuthorized", "NotValid"].includes(name) || /is not authorized to (user )?decrypt/i.test(text);
    got = pass ? `refused (${name ?? "not authorized to decrypt"})` : `inconclusive: ${text.trim().slice(0, 200)}`;
  }
  checks.push({ what, got, pass }); say(`${pass ? "PASS" : "FAIL"}  ${what}: ${got}`);
}

const [alice, bob, verifier, stranger] = ["alice", "bob", "verifier", "stranger"].map(actor);
if (FORK) for (const a of [alice, bob, verifier, stranger]) await pub.request({ method: "anvil_setBalance", params: [a.address, toHex(parseEther("1"))] });
else {
  const boss = createWalletClient({ account: privateKeyToAccount(keys.deployer), chain, transport: http(rpc) });
  for (const [a, need] of [[alice, "0.003"], [bob, "0.001"], [verifier, "0.0002"], [stranger, "0.0004"]]) {
    if ((await pub.getBalance({ address: a.address })) >= parseEther(need) / 2n) continue;
    await pub.waitForTransactionReceipt({ hash: await boss.sendTransaction({ to: a.address, value: parseEther(need) }) });
    say(`funded ${a.name} with ${need} testnet BNB`);
  }
}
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
