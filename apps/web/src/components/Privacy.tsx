"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Address, Hex } from "viem";
import { useConnection } from "wagmi";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { PRIVATE_CONTRACTS, deployed } from "@/lib/contracts";
import { explain } from "@/lib/errors";
import { useAutoHide } from "./useAutoHide";

export type Secret = { handle?: Hex; contract: Address };
const ZERO = /^0x0*$/;
export const isEmpty = (h?: string) => !h || ZERO.test(h);
const AT_ONCE = 30; // Zama takes 32 amounts per request
const toBig = (v: unknown) => (typeof v === "boolean" ? (v ? 1n : 0n) : BigInt(v as string | number | bigint));

type Ctx = {
  visible: boolean; busy: boolean; error?: string;
  reveal: () => Promise<boolean>; hide: () => void;
  read: (handle: Hex, contract: Address) => Promise<bigint>;
  /** Keeps values on screen while an action runs. Call the returned function when it ends. */
  hold: () => () => void;
  /** True after values hid themselves, until the next reveal. */
  slept: boolean;
};
const PrivacyContext = createContext<Ctx | null>(null);
export const usePrivacy = () => { const c = useContext(PrivacyContext); if (!c) throw new Error("PrivacyProvider missing"); return c; };

/**
 * Decrypted values, the read permit and its key live only in this tab's memory (see `storage` in Providers).
 * Hiding, switching wallet or reloading drops all three, so every reveal is confirmed in the wallet again.
 */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const sdk = useZamaSDK();
  const qc = useQueryClient();
  const { address } = useConnection();
  const [openFor, setOpenFor] = useState<Address>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [slept, setSlept] = useState(false);
  const [seen, setSeen] = useState(address);
  if (seen !== address) { setSeen(address); setOpenFor(undefined); setSlept(false); }
  // Whose values may be read right now. A ref, so work already under way stops the moment the user hides,
  // instead of making the SDK ask the wallet for a permit nobody requested.
  const open = useRef<Address>(undefined);
  const asking = useRef<Promise<boolean>>(undefined), closing = useRef<Promise<void>>(undefined);
  const queue = useRef<{ handle: Hex; contract: Address; ok: (v: bigint) => void; no: (e: unknown) => void }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Keyed to the address, so switching account hides values in the same render.
  const visible = !!address && openFor === address;
  useEffect(() => () => { open.current = undefined; qc.removeQueries({ queryKey: ["private"] }); }, [address, qc]);

  const flush = useCallback(async () => {
    const all = queue.current; queue.current = [];
    const ask = async (items: typeof all) => {
      if (!open.current) throw new Error("Your values are hidden.");
      return (await sdk.decryption.decryptValues(items.map((i) => ({ encryptedValue: i.handle, contractAddress: i.contract })))) as Record<string, unknown>;
    };
    for (let n = 0; n < all.length; n += AT_ONCE) {
      const batch = all.slice(n, n + AT_ONCE);
      try {
        const r = await ask(batch);
        batch.forEach((i) => i.ok(toBig(r[i.handle])));
      } catch (e) {
        if (batch.length === 1) { batch[0].no(e); continue; }
        // One unreadable or not-yet-computed value must not hide the others.
        await Promise.all(batch.map(async (i) => { try { i.ok(toBig((await ask([i]))[i.handle])); } catch (x) { i.no(x); } }));
      }
    }
  }, [sdk]);

  /** Batches the values a page needs into as few requests to Zama as possible. */
  const read = useCallback((handle: Hex, contract: Address) => isEmpty(handle) ? Promise.resolve(0n) : new Promise<bigint>((ok, no) => {
    queue.current.push({ handle, contract, ok, no });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 40);
  }), [flush]);

  const reveal = useCallback(async () => {
    if (!address) return false;
    if (open.current === address) return true;
    const ask = async () => {
      setBusy(true); setError(undefined); setSlept(false);
      try {
        await closing.current;
        if (deployed) {
          // Clearing first means a leftover permit can never skip the wallet.
          await sdk.permits.clear();
          await sdk.permits.grantPermit(PRIVATE_CONTRACTS);
        }
        open.current = address; setOpenFor(address);
        return true;
      } catch (e) { setError(explain(e)); return false; } finally { setBusy(false); asking.current = undefined; }
    };
    return (asking.current ??= ask());
  }, [address, sdk]);

  const hide = useCallback(() => {
    open.current = undefined; setOpenFor(undefined);
    qc.removeQueries({ queryKey: ["private"] });
    closing.current = sdk.permits.clear().catch(() => {});
  }, [qc, sdk]);
  const held = useRef(0);
  const hold = useCallback(() => { held.current++; let done = false; return () => { if (!done) { done = true; held.current--; } }; }, []);
  useAutoHide(visible, () => { hide(); setSlept(true); }, held);
  const value = useMemo(() => ({ visible, busy, error, reveal, hide, read, hold, slept }), [visible, busy, error, reveal, hide, read, hold, slept]);
  return <PrivacyContext value={value}>{children}</PrivacyContext>;
}

export type Decrypted = { value?: bigint; loading: boolean; failed: boolean };
/** Values stay undefined until the user reveals. A handle never changes meaning, so results never go stale. */
export function useSecrets(items: Secret[]): Decrypted[] {
  const { visible, read } = usePrivacy();
  const { address } = useConnection();
  return useQueries({
    queries: items.map((i) => ({
      queryKey: ["private", address, i.handle ?? "0x0"],
      queryFn: () => read(i.handle!, i.contract),
      enabled: visible && i.handle !== undefined,
      staleTime: Infinity, gcTime: 60_000, retry: 5, retryDelay: 4_000,
    })),
    combine: (rs) => rs.map((r) => ({ value: visible ? r.data : undefined, loading: r.isFetching, failed: r.isError })),
  });
}
