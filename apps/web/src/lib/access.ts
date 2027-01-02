import { encodeFunctionData, parseAbi, type Address } from "viem";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { D } from "./contracts";
/**
 * Zama's own access list lets a wallet share what it can read, per contract and until a date. CipherFi adds no
 * contract for this. The list can bundle several changes, so sharing takes one confirmation.
 */
export const ACL = bscTestnet.aclContractAddress as Address;
export const aclAbi = parseAbi([
  "function delegateForUserDecryption(address delegate, address contractAddress, uint64 expirationDate)",
  "function revokeDelegationForUserDecryption(address delegate, address contractAddress)",
  "function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) view returns (uint64)",
  "function multicall(bytes[] data) returns (bytes[] results)",
  "error AlreadyDelegatedOrRevokedInSameBlock(address delegator, address delegate, address contractAddress, uint256 blockNumber)",
  "error NotDelegatedYet(address delegator, address delegate, address contractAddress)",
  "error SenderCannotBeDelegate(address delegate)",
]);
export type GroupKey = "balances" | "position" | "savings" | "agreements";
export const GROUPS: { key: GroupKey; name: string; hint: string; contracts: Address[] }[] = [
  { key: "balances", name: "Balances", hint: "What you hold in cUSDC, ctBNB and ctUSDT, and the amount of every transfer you made or received in them.", contracts: [D.cUSDC, D.cBNB, D.cUSDT] },
  { key: "position", name: "Collateral, debt and supply", hint: "What you put up, borrowed and lent to the pool.", contracts: [D.margin, D.lend] },
  { key: "savings", name: "Savings goals", hint: "What you saved, and your targets.", contracts: [D.vault] },
  { key: "agreements", name: "Invoices, escrows, loans, bids, payroll, team money and launched tokens", hint: "Every amount you can read in these. In a team, that includes the team's. If you run a payroll, that includes everyone's pay.", contracts: [D.pay] },
];
export const share = (viewer: Address, contracts: Address[], until: number) =>
  ({ address: ACL, abi: aclAbi, functionName: "multicall", args: [contracts.map((c) => encodeFunctionData({ abi: aclAbi, functionName: "delegateForUserDecryption", args: [viewer, c, BigInt(until)] }))] }) as const;
export const unshare = (viewer: Address, contracts: Address[]) =>
  ({ address: ACL, abi: aclAbi, functionName: "multicall", args: [contracts.map((c) => encodeFunctionData({ abi: aclAbi, functionName: "revokeDelegationForUserDecryption", args: [viewer, c] }))] }) as const;

/** Wallets this browser has shared with. Addresses only; who can read what is always checked on chain. */
const key = (a: string) => `cipherfi.viewers.${a.toLowerCase()}`;
export function viewers(a?: string): Address[] {
  if (!a || typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(key(a)) ?? "[]"); } catch { return []; }
}
export function addViewer(a: string, v: Address) {
  try { localStorage.setItem(key(a), JSON.stringify([v, ...viewers(a).filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 30))); } catch { /* storage blocked */ }
}
