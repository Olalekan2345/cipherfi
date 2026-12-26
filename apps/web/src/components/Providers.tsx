"use client";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig } from "@zama-fhe/react-sdk/wagmi";
import { memoryStorage } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { RPC_URLS } from "@/lib/config";
import { wagmiConfig } from "@/lib/wagmi";
import { PrivacyProvider } from "./Privacy";

// Encryption runs in the browser. No usage telemetry.
// The SDK's default storage is IndexedDB, where it also caches decrypted values in the clear. Memory keeps them off the disk.
const zamaConfig = createConfig({
  chains: [{ ...bscTestnet, network: RPC_URLS[0] }],
  wagmiConfig,
  relayers: { [bscTestnet.id]: web({ offloadEncrypt: "auto" }) },
  storage: memoryStorage,
  permitTTL: 1,
  clearCredentialsOnWalletChange: true,
  telemetry: "off",
});

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 8_000, retry: 2 } } }));
  // Early builds used the default storage. Remove what they left in this browser.
  useEffect(() => { try { indexedDB.deleteDatabase("CredentialStore"); } catch { /* storage blocked */ } }, []);
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <ZamaProvider config={zamaConfig}><PrivacyProvider>{children}</PrivacyProvider></ZamaProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
