"use client";
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { PrivyProvider, useConnectWallet, usePrivy, useWallets, type ConnectedWallet, type PrivyClientConfig, type WalletListEntry } from "@privy-io/react-auth";
import { bscTestnet } from "viem/chains";
import { PRIVY_APP_ID } from "@/lib/config";
import type { Phone } from "@/lib/phone";

// On a computer one code fits every wallet app. On a phone there is nothing to scan, so list the apps to open.
const onPhone = matchMedia("(pointer: coarse)").matches;
const walletList: WalletListEntry[] = onPhone ? ["metamask", "okx_wallet", "binance", "bitget_wallet", "wallet_connect"] : ["wallet_connect_qr"];
const description = onPhone ? "Pick the wallet app on this phone. CipherFi runs on BNB testnet." : "Scan the code with any wallet app. CipherFi runs on BNB testnet.";

// Only Privy's wallet connection is used: no login, no account and no wallet made by Privy.
const config: PrivyClientConfig = {
  defaultChain: bscTestnet, supportedChains: [bscTestnet],
  appearance: { theme: "light", accentColor: "#14151c", logo: "/brand/cipherfi-lockup-light.svg", walletChainType: "ethereum-only", walletList },
  embeddedWallets: { ethereum: { createOnLogin: "off" }, solana: { createOnLogin: "off" }, showWalletUIs: false },
};

type Api = { pair: () => Promise<Phone>; restore: () => Promise<Phone | undefined> };
const toPhone = async (w: ConnectedWallet): Promise<Phone> => ({ provider: (await w.getEthereumProvider()) as Phone["provider"], disconnect: () => w.disconnect() });
const overPhone = (w: ConnectedWallet) => /wallet_connect/.test(w.connectorType);

function Bridge({ onReady }: { onReady: (api: Api) => void }) {
  const asked = useRef<{ ok: (p: Phone) => void; no: (e: Error) => void } | null>(null);
  // useWallets has its own ready flag, but it waits for the frame that holds Privy's built-in wallets. Our cross-origin isolation blocks that frame, and we don't need it.
  const { ready } = usePrivy(), { wallets } = useWallets();
  const { connectWallet } = useConnectWallet({
    onSuccess: ({ wallet }) => { const a = asked.current; asked.current = null; if (a) void toPhone(wallet as ConnectedWallet).then(a.ok, a.no); },
    onError: () => { asked.current?.no(new Error("No wallet was connected.")); asked.current = null; },
  });
  const now = useRef({ wallets, connectWallet });
  useEffect(() => { now.current = { wallets, connectWallet }; });
  useEffect(() => {
    if (ready) onReady({
      pair: () => new Promise((ok, no) => { asked.current = { ok, no }; now.current.connectWallet({ description, walletList }); }),
      restore: async () => {
        for (let i = 0; i < 32; i++) { const w = now.current.wallets.find(overPhone); if (w) return toPhone(w); await new Promise((r) => setTimeout(r, 250)); }
      },
    });
  }, [ready, onReady]);
  return null;
}

let api: Promise<Api> | undefined;
/** Privy lives in its own small React tree, so the rest of the app never depends on it. */
const start = () => (api ??= new Promise<Api>((onReady, fail) => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  root.render(<PrivyProvider appId={PRIVY_APP_ID} config={config}><Bridge onReady={onReady} /></PrivyProvider>);
  setTimeout(() => fail(new Error("Phone connections aren't available right now. Try a browser wallet.")), 20_000);
}).catch((e) => { api = undefined; throw e; }));

export const pair = async () => (await start()).pair();
export const restore = async () => (await start()).restore();
