import type { Address } from "viem";
import raw from "@/generated/deployment.json";

export type Deployment = {
  chainId: number; startBlock: number; deployer: Address; USDC: Address; cUSDC: Address; faucet: Address; tBNB: Address; tUSDT: Address;
  cBNB: Address; cUSDT: Address; oracle: Address; margin: Address; lend: Address; vault: Address; passport: Address; swap: Address; pay: Address; pilot: Address;
  loans: Address; treasury: Address; sale: Address; payroll: Address; launch: Address; launchMint: Address; duel: Address;
};
export const deployed = "passport" in raw;
/** Private loans, team treasury and sealed sales came after the first deployment, so a manifest may not have them yet. */
export const extras = "loans" in raw;
/** Payroll came later, then the launchpad, then the game. */
export const hasPayroll = "payroll" in raw, hasLaunch = "launch" in raw, hasDuel = "duel" in raw;
const zero = "0x0000000000000000000000000000000000000000" as Address;
/** Every address is zero until a manifest exists. Reads are disabled in that state. */
export const D: Deployment = deployed
  ? ({ loans: zero, treasury: zero, sale: zero, payroll: zero, launch: zero, launchMint: zero, duel: zero, ...(raw as Record<string, unknown>) } as unknown as Deployment)
  : (new Proxy({ chainId: 97, startBlock: 0 }, { get: (t, k) => (k in t ? t[k as "chainId"] : zero) }) as unknown as Deployment);

export type AssetKey = "USDC" | "BNB" | "USDT";
export type Asset = { key: AssetKey; publicSymbol: string; symbol: string; underlying: Address; token: Address; publicDecimals: number; note: string };
export const ASSETS: Asset[] = [
  { key: "USDC", publicSymbol: "USDCMock", symbol: "cUSDC", underlying: D.USDC, token: D.cUSDC, publicDecimals: 6, note: "Zama's official test wrapper" },
  { key: "BNB", publicSymbol: "tBNBx", symbol: "ctBNB", underlying: D.tBNB, token: D.cBNB, publicDecimals: 18, note: "CipherFi test token" },
  { key: "USDT", publicSymbol: "tUSDT", symbol: "ctUSDT", underlying: D.tUSDT, token: D.cUSDT, publicDecimals: 6, note: "CipherFi test token" },
];
export const assetByToken = (t: string) => ASSETS.find((a) => a.token.toLowerCase() === t.toLowerCase());
export const PRIME_POLICY = 6;
/** Contracts one read permit covers. Zama allows up to 10 per signature, so the later modules and launched tokens also let Cipher Pay's entry read their values. */
export const PRIVATE_CONTRACTS: Address[] = [D.cUSDC, D.cBNB, D.cUSDT, D.margin, D.lend, D.vault, D.passport, D.swap, D.pay, D.pilot];
export const NAMES: Record<string, string> = Object.fromEntries(
  ([["faucet", "Faucet"], ["margin", "Cipher Margin"], ["lend", "Cipher Lend"], ["vault", "Cipher Vault"], ["passport", "Capital Passport"], ["swap", "Cipher Swap"], ["pay", "Cipher Pay"], ["pilot", "Cipher Pilot"], ["cUSDC", "cUSDC"], ["cBNB", "ctBNB"], ["cUSDT", "ctUSDT"],
    ...(extras ? [["loans", "Cipher Loans"], ["treasury", "Cipher Treasury"], ["sale", "Cipher Sale"]] as const : []), ...(hasPayroll ? [["payroll", "Cipher Payroll"]] as const : []), ...(hasLaunch ? [["launch", "Cipher Launch"]] as const : []), ...(hasDuel ? [["duel", "Cipher Duel"]] as const : [])] as const)
    .map(([k, n]) => [D[k].toLowerCase(), n]),
);
