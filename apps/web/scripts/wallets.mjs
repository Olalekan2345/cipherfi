// Creates throwaway BNB testnet wallets in .wallets/ (git-ignored). Prints addresses only, never keys. Never overwrites.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
const dir = fileURLToPath(new URL("../../../.wallets/", import.meta.url)), file = `${dir}testnet.json`;
if (!existsSync(file)) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(Object.fromEntries(["deployer", "alice", "bob", "verifier", "stranger"].map((n) => [n, generatePrivateKey()]))), { mode: 0o600, flag: "wx" });
}
for (const [n, k] of Object.entries(JSON.parse(readFileSync(file, "utf8")))) console.log(n.padEnd(9), privateKeyToAccount(k).address);
