"use client";
import type { EIP1193Provider } from "viem";
import { createConnector } from "wagmi";
import { injected } from "wagmi/connectors";

export const PHONE = "phone";
export type Phone = { provider: EIP1193Provider; disconnect: () => void };

const KEY = "cipherfi.phone";
const flag = {
  get: () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } },
  set: (on: boolean) => { try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* storage blocked */ } },
};

/**
 * A wallet app on a phone, reached over WalletConnect through Privy.
 * Privy sends usage data to its own servers, so its code loads only when someone picks this option, or returns with a phone still connected.
 */
export function phoneWallet() {
  let phone: Phone | undefined, restoring: Promise<void> | undefined;
  const base = injected({ shimDisconnect: false, target: () => ({ id: PHONE, name: "Phone wallet", provider: () => phone?.provider as never }) });
  const privy = () => import("@/components/PhoneWallet");
  const forget = () => { phone = undefined; restoring = undefined; flag.set(false); };
  return createConnector((config) => {
    const inner = base(config);
    return {
      ...inner,
      async connect(p) {
        if (!p?.isReconnecting) phone = await (await privy()).pair();
        try {
          const done = await inner.connect.call(this, p);
          flag.set(true);
          return done as never;
        } catch (e) { phone?.disconnect(); forget(); throw e; }
      },
      async disconnect() {
        await inner.disconnect.call(this).catch(() => {});
        phone?.disconnect();
        forget();
      },
      async getProvider() {
        if (!phone && typeof window !== "undefined" && flag.get())
          await (restoring ??= privy().then((m) => m.restore()).then((p) => { if (p) phone = p; else forget(); }, forget));
        return inner.getProvider.call(this);
      },
      isAuthorized: async function () { return flag.get() && inner.isAuthorized.call(this); },
      onDisconnect(e) { inner.onDisconnect.call(this, e); forget(); },
    };
  });
}
