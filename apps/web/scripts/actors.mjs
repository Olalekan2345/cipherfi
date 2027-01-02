// Test wallets that act on BNB testnet or a fork. Shared by every live-*.mjs script.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, encodeFunctionData, http, keccak256, parseEther, parseEventLogs, toHex } from "viem";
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
const journalFile = `${root}.wallets/journey${/live(-extras|-payroll|-launch|-duel)/.exec(process.argv[1])?.[1] ?? ""}-97.json`;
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
    if (!log.some((l) => l.hash === hash)) log.push({ actor: name, label, hash, block: Number(rc.blockNumber), gas: Number(rc.gasUsed) });
    say(`${name}: ${label} (${rc.gasUsed} gas)${seen ? " [already confirmed]" : ""}`);
    return rc;
  };
  const proof = (type) => (contract, ...values) => (queue = queue.catch(() => {}).then(async () => { // one proof at a time: each one saturates a core
    const r = await sdk.encrypt({ values: values.map((value) => ({ type, value })), contractAddress: contract, userAddress: account.address });
    return [...r.encryptedValues, r.inputProof];
  }));
  me.enc = proof("euint64"); me.enc8 = proof("euint8");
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

/** The public results of a closed round, a pool or a sale, with Zama's proof. */
async function openPublic(who, handles) {
  for (let i = 1; ; i++) try { const r = await who.sdk.decryption.decryptPublicValues(handles); return { values: handles.map((h) => BigInt(r.clearValues[h])), proof: r.decryptionProof }; } catch (e) { if (i > 15) throw e; await wait(5_000); }
}
/** Passes only when the contract itself says no, with this reason. */
const ZAMA = [{ type: "error", name: "KMSInvalidSigner", inputs: [{ type: "address" }] }, { type: "error", name: "KMSSignatureThresholdNotReached", inputs: [{ type: "uint256" }] }]; // how its verifier refuses a proof
const stops = (what, from, address, abi, fn, args, reason) => check(what, async () => {
  try { await pub.simulateContract({ account: from.address, address, abi: [...A[abi], ...A.errors, ...ZAMA], functionName: fn, args }); return "allowed"; }
  catch (e) { return e.walk?.((x) => x.data?.errorName)?.data?.errorName ?? `inconclusive: ${e.shortMessage}`; }
}, reason);
/** Writes what happened, for docs/hackathon. Returns how many checks failed. */
function evidence(file, title, script) {
  const bad = checks.filter((c) => !c.pass).length;
  say(`${log.length} transactions, ${checks.length - bad} checks passed, ${bad} failed${FORK ? " (fork: decryption checks skipped)" : ""}`);
  if (FORK) return bad;
  writeFileSync(`${root}docs/hackathon/${file}`, `# Testnet evidence: ${title}\n\nWritten by apps/web/scripts/${script} on ${new Date().toISOString()}. Chain 97, real Zama coprocessor and KMS.\n\n**${checks.length - bad} checks passed, ${bad} failed.** Amounts are raw values with 6 decimals, so 100000000 is 100.\n\n| Check | Result | |\n|---|---|---|\n${checks.map((c) => `| ${c.what} | ${c.got.split("\n")[0].slice(0, 220)} | ${c.pass ? "pass" : "FAIL"} |`).join("\n")}\n\n## Transactions\n\n| Who | Action | Block | Gas | Transaction |\n|---|---|---|---|---|\n${log.map((l) => `| ${l.actor} | ${l.label} | ${l.block} | ${l.gas} | [${l.hash.slice(0, 12)}…](https://testnet.bscscan.com/tx/${l.hash}) |`).join("\n")}\n`);
  say("evidence written");
  return bad;
}

/** Tops up the test wallets from the deployer, or for free on a fork. */
async function fund(list) {
  if (FORK) { for (const [a] of list) await pub.request({ method: "anvil_setBalance", params: [a.address, toHex(parseEther("1"))] }); return; }
  const boss = createWalletClient({ account: privateKeyToAccount(keys.deployer), chain, transport: http(rpc) });
  for (const [a, need] of list) {
    if ((await pub.getBalance({ address: a.address })) >= parseEther(need) / 2n) continue;
    await pub.waitForTransactionReceipt({ hash: await boss.sendTransaction({ to: a.address, value: parseEther(need) }) });
    say(`funded ${a.name} with ${need} testnet BNB`);
  }
}
export { A, FORK, D, pub, root, log, checks, say, wait, actor, fund, read, usd, event, moved, check, refused, stops, openPublic, evidence, journal };
