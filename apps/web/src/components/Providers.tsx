"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { WagmiProvider, useConfig, useConnectors } from "wagmi";
import { reconnect } from "wagmi/actions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig } from "@zama-fhe/react-sdk/wagmi";
import { memoryStorage } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { SEPOLIA_RPC } from "@/lib/config";
import { provider, wagmiConfig } from "@/lib/wagmi";
import { PrivacyProvider } from "./Privacy";

// Encryption runs in the browser. No usage telemetry.
// The SDK's default storage is IndexedDB, where it also caches decrypted values in the clear. Memory keeps them off the disk.
const zamaConfig = createConfig({
  chains: [{ ...bscTestnet, network: provider, keyVerification: { chain: { ...bscTestnet.keyVerification.chain, network: SEPOLIA_RPC } } }],
  wagmiConfig,
  relayers: { [bscTestnet.id]: web({ offloadEncrypt: "auto" }) },
  storage: memoryStorage,
  permitTTL: 1,
  clearCredentialsOnWalletChange: true,
  telemetry: "off",
});

/**
 * After a refresh, brings back the wallet used last and asks no other. wagmi's own version waits for every wallet in
 * the browser, so one that never answers leaves the page disconnected while the wallet says it is connected.
 * It runs again when a wallet appears late.
 */
function Reconnect() {
  const config = useConfig(), connectors = useConnectors(), done = useRef(false);
  useEffect(() => {
    // The next task, because wagmi restores its own state right after this effect.
    const timer = setTimeout(async () => {
      const last = await config.storage?.getItem("recentConnectorId"), connector = connectors.find((c) => c.id === last);
      if (!connector || done.current || config.state.status !== "disconnected") return;
      done.current = true;
      void reconnect(config, { connectors: [connector] });
    });
    return () => clearTimeout(timer);
  }, [config, connectors]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 8_000, retry: 2 } } }));
  // Early builds used the default storage. Remove what they left in this browser.
  useEffect(() => { try { indexedDB.deleteDatabase("CredentialStore"); } catch { /* storage blocked */ } }, []);
  return (
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      <Reconnect />
      <QueryClientProvider client={qc}>
        <ZamaProvider config={zamaConfig}><PrivacyProvider>{children}</PrivacyProvider></ZamaProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
