export const CHAIN_ID = 97 as const;
// Ordered by how long they keep state. NEXT_PUBLIC_RPC_URL (public by nature) goes first when set.
export const RPC_URLS = [
  ...(process.env.NEXT_PUBLIC_RPC_URL ? [process.env.NEXT_PUBLIC_RPC_URL] : []),
  "https://bsc-testnet-rpc.publicnode.com",
  "https://bsc-testnet.drpc.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
];
// Keeps events from CipherFi's first block on, where the nodes above keep hours or days. It allows one question a second and 300 a day.
export const OLD_EVENTS_RPC = "https://bnb-testnet.api.onfinality.io/public";
// Where Zama's SDK checks its encryption key. It takes one address only, so it comes from another operator than the busy node above.
export const SEPOLIA_RPC = "https://rpc.sepolia.ethpandaops.io";
export const EXPLORER = "https://testnet.bscscan.com";
export const GAS_FAUCET = "https://www.bnbchain.org/en/testnet-faucet";
export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/address/${a}`;
/** Launched tokens this website doesn't show, by their number. The contract can't remove one, so this is the only way to take a harmful name or picture off the site. */
export const HIDDEN_COINS: number[] = [];
export const MAX64 = 2n ** 64n - 1n;
/** Names CipherFi to Privy, which connects phone wallets. Public. Which websites may use it is set in Privy's dashboard. Never add the App Secret. */
export const PRIVY_APP_ID = "cmy6coquy00k90gjvdpbw1hm4";
