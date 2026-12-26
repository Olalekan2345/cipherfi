export const CHAIN_ID = 97 as const;
// Ordered by how long they keep state. NEXT_PUBLIC_RPC_URL (public by nature) goes first when set.
export const RPC_URLS = [
  ...(process.env.NEXT_PUBLIC_RPC_URL ? [process.env.NEXT_PUBLIC_RPC_URL] : []),
  "https://bsc-testnet-rpc.publicnode.com",
  "https://bsc-testnet.drpc.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
];
export const EXPLORER = "https://testnet.bscscan.com";
export const GAS_FAUCET = "https://www.bnbchain.org/en/testnet-faucet";
export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/address/${a}`;
export const MAX64 = 2n ** 64n - 1n;
