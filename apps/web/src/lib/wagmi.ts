"use client";
import { createConfig, fallback, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { bscTestnet } from "viem/chains";
import { RPC_URLS } from "./config";

/** BNB testnet only. EIP-6963 discovery lists every installed browser wallet. */
export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected()],
  transports: { [bscTestnet.id]: fallback(RPC_URLS.map((u) => http(u, { timeout: 15_000, retryCount: 1 }))) },
  ssr: true,
});
declare module "wagmi" { interface Register { config: typeof wagmiConfig } }
