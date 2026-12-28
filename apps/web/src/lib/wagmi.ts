"use client";
import { createPublicClient, type EIP1193Provider } from "viem";
import { createConfig, fallback, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { bscTestnet } from "viem/chains";
import { RPC_URLS } from "./config";
import { phoneWallet } from "./phone";

/** Asks the next node as soon as one refuses, then goes round again. Free nodes turn away whole internet connections at times. */
const transport = fallback(RPC_URLS.map((u) => http(u, { timeout: 8_000, retryCount: 0 })));
/** The same nodes for Zama's SDK, which would otherwise depend on one. */
export const provider = { request: createPublicClient({ chain: bscTestnet, transport }).request } as EIP1193Provider;

/** BNB testnet only. EIP-6963 discovery lists every installed browser wallet; phones connect through Privy. */
export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected(), phoneWallet()],
  transports: { [bscTestnet.id]: transport },
  ssr: true,
});
declare module "wagmi" { interface Register { config: typeof wagmiConfig } }
