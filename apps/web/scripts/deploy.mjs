// Deploys CipherFi to BNB testnet (or FORK=http://127.0.0.1:port), then syncs addresses into the app.
//   node scripts/deploy.mjs          everything
//   node scripts/deploy.mjs extras   only what the existing deployment doesn't have yet, next to it
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, formatEther, http, parseEther, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
const root = fileURLToPath(new URL("../../../", import.meta.url)), contracts = `${root}packages/contracts`;
const FORK = process.env.FORK;
if (FORK && !/^http:\/\/(127\.0\.0\.1|localhost):/.test(FORK)) throw new Error("FORK must be a local node.");
const rpc = FORK ?? process.env.BNB_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const manifest = `deployments/${FORK ? "fork" : "97"}.json`;
const EXTRAS = process.argv[2] === "extras", base = "deployments/97.json";
if (EXTRAS && !FORK && JSON.parse(readFileSync(`${contracts}/${base}`, "utf8")).payroll) throw new Error(`${base} already has everything.`);
if (!EXTRAS && !FORK && existsSync(`${contracts}/${manifest}`)) throw new Error(`${manifest} exists. Move it away first if you really want a second deployment.`);
const wallets = `${root}.wallets/testnet.json`;
const key = FORK ? generatePrivateKey() : process.env.BNB_TESTNET_DEPLOYER_PRIVATE_KEY || (existsSync(wallets) ? JSON.parse(readFileSync(wallets, "utf8")).deployer : undefined);
if (!key) throw new Error("No deployer key. Run scripts/wallets.mjs first.");
const { address } = privateKeyToAccount(key), pub = createPublicClient({ transport: http(rpc) });
if ((await pub.getChainId()) !== 97) throw new Error("Not BNB testnet.");
if (FORK) await pub.request({ method: "anvil_setBalance", params: [address, toHex(parseEther("1"))] });
const have = await pub.getBalance({ address });
console.log(`deployer ${address} has ${formatEther(have)} BNB`);
const need = EXTRAS ? "0.001" : "0.01"; // one or a few contracts, or all of them
if (have < parseEther(need)) throw new Error(`Send at least ${EXTRAS ? "0.003" : "0.03"} testnet BNB to ${address}.`);
const draft = `deployments/pending.json`; // Solidity writes this while simulating, so it proves nothing yet
const env = { ...process.env, BNB_TESTNET_DEPLOYER_PRIVATE_KEY: key, MANIFEST: draft, BASE: base, ETHERSCAN_API_KEY: process.env.BSCSCAN_API_KEY ?? "" };
const verify = process.env.VERIFY && !FORK ? ["--verify"] : [];
const run = (cmd, args, cwd, e = env) => { const r = spawnSync(cmd, args, { cwd, env: e, stdio: "inherit" }); if (r.status !== 0) process.exit(r.status ?? 1); };
// BNB testnet reports a zero base fee, from which forge derives a 1 wei fee that is never mined. Use the node's own price.
const gasPrice = String(await pub.getGasPrice());
run("forge", ["script", `script/${EXTRAS ? "DeployExtras" : "Deploy"}.s.sol`, "--rpc-url", rpc, "--broadcast", "--legacy", "--with-gas-price", gasPrice, ...(FORK ? [] : ["--slow"]), ...verify], contracts);
// Only addresses that hold code on chain become the manifest.
const made = JSON.parse(readFileSync(`${contracts}/${draft}`, "utf8"));
for (const [name, a] of Object.entries(made)) {
  if (typeof a !== "string" || name === "deployer") continue;
  const code = await pub.getCode({ address: a });
  if (!code || code === "0x") throw new Error(`${name} has no code at ${a}. Manifest not written.`);
}
renameSync(`${contracts}/${draft}`, `${contracts}/${manifest}`);
run("node", ["scripts/sync.mjs"], `${root}apps/web`, { ...process.env, MANIFEST: `${contracts}/${manifest}` });
