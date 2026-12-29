"use client";
import type { Hex } from "viem";
import { useBalance, useConnection, useReadContract, useReadContracts } from "wagmi";
import { erc20Abi, faucetAbi, lendAbi, marginAbi, oracleAbi, passportAbi, tokenAbi, vaultAbi } from "@/generated/abis";
import { useSecrets } from "@/components/Privacy";
import { CHAIN_ID } from "./config";
import { ASSETS, D, deployed } from "./contracts";
import { worth } from "./format";

const RAY = 10n ** 27n;
const live = { refetchInterval: 15_000 };

/** Public market facts. The exact amounts supplied and borrowed are encrypted, so they are not here. */
export function useMarket() {
  const q = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: D.lend, abi: lendAbi, functionName: "indexes", chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "rates", chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "band", chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "bandAt", chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "pokedAt", chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "pendingBand", chainId: CHAIN_ID },
      { address: D.oracle, abi: oracleAbi, functionName: "price", args: [D.cBNB], chainId: CHAIN_ID },
    ],
    query: { enabled: deployed, ...live },
  });
  const [ix, rt, band, bandAt, pokedAt, pending, price] = q.data ?? [];
  return {
    loading: q.isLoading, failed: q.isError, refetch: q.refetch,
    supplyIndex: ix?.result?.[0], borrowIndex: ix?.result?.[1],
    supplyBps: rt?.result?.[0], borrowBps: rt?.result?.[1], fresh: rt?.result?.[2],
    band: band?.result === undefined ? undefined : Number(band.result), bandAt: Number(bandAt?.result ?? 0n), pokedAt: Number(pokedAt?.result ?? 0n),
    pendingBand: pending?.result as Hex | undefined,
    bnbPrice: price?.result, priceStale: price?.status === "failure",
  };
}

/** Everything about the connected wallet: public balances, encrypted handles, and values once revealed. */
export function useAccount() {
  const { address } = useConnection();
  const on = deployed && !!address;
  const me = address ?? "0x0000000000000000000000000000000000000000";
  const gas = useBalance({ address, chainId: CHAIN_ID, query: { enabled: !!address, ...live } });
  const pub = useReadContracts({
    allowFailure: false,
    contracts: ASSETS.map((a) => ({ address: a.underlying, abi: erc20Abi, functionName: "balanceOf", args: [me], chainId: CHAIN_ID }) as const),
    query: { enabled: on, ...live },
  });
  const enc = useReadContracts({
    allowFailure: false,
    contracts: ASSETS.map((a) => ({ address: a.token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [me], chainId: CHAIN_ID }) as const),
    query: { enabled: on, ...live },
  });
  const pos = useReadContracts({
    allowFailure: false,
    contracts: [
      { address: D.margin, abi: marginAbi, functionName: "collateralOf", args: [me], chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "scaledDebtOf", args: [me], chainId: CHAIN_ID },
      { address: D.lend, abi: lendAbi, functionName: "sharesOf", args: [me], chainId: CHAIN_ID },
    ],
    query: { enabled: on, ...live },
  });
  const claim = useReadContract({ address: D.faucet, abi: faucetAbi, functionName: "nextClaimAt", args: [me], chainId: CHAIN_ID, query: { enabled: on } });
  const goals = useGoals();
  const m = useMarket();
  const h = (x: unknown) => x as Hex | undefined;
  const s = useSecrets([
    ...ASSETS.map((a, i) => ({ handle: h(enc.data?.[i]), contract: a.token })),
    { handle: h(pos.data?.[0]), contract: D.margin }, { handle: h(pos.data?.[1]), contract: D.lend }, { handle: h(pos.data?.[2]), contract: D.lend },
  ]);
  const scale = (v: bigint | undefined, i: bigint | undefined, up = false) => (v === undefined || i === undefined ? undefined : (v * i + (up ? RAY - 1n : 0n)) / RAY);
  const [usdc, bnb, usdt, coll, debtS, sharesS] = s;
  const p = m.bnbPrice;
  const collateral = coll.value, debt = scale(debtS.value, m.borrowIndex, true), supplied = scale(sharesS.value, m.supplyIndex);
  const collateralUsd = collateral !== undefined && p ? worth(collateral, p) : undefined;
  const walletUsd = usdc.value !== undefined && bnb.value !== undefined && usdt.value !== undefined && p ? usdc.value + usdt.value + worth(bnb.value, p) : undefined;
  const limit = collateralUsd === undefined ? undefined : (collateralUsd * 7000n) / 10000n;
  return {
    address, gas: gas.data?.value, market: m,
    loading: on && (pub.isLoading || enc.isLoading || pos.isLoading), failed: pub.isError || enc.isError || pos.isError,
    decrypting: s.some((x) => x.loading), decryptFailed: s.some((x) => x.failed),
    publicBalances: pub.data as readonly bigint[] | undefined, handles: enc.data as readonly Hex[] | undefined,
    balances: [usdc.value, bnb.value, usdt.value] as const,
    collateral, debt, supplied, collateralUsd, walletUsd, savings: goals.total, goals,
    capacity: limit === undefined || debt === undefined ? undefined : limit > debt ? limit - debt : 0n,
    usedPct: !limit || debt === undefined ? undefined : Number((debt * 10000n) / limit) / 100,
    nextClaimAt: claim.data === undefined ? undefined : Number(claim.data),
  };
}

export function useGoals() {
  const { address } = useConnection();
  const m = useMarket();
  const ids = useReadContract({ address: D.vault, abi: vaultAbi, functionName: "goalsOf", args: [address!], chainId: CHAIN_ID, query: { enabled: deployed && !!address, ...live } });
  const gs = useReadContracts({
    allowFailure: false,
    contracts: (ids.data ?? []).map((id) => ({ address: D.vault, abi: vaultAbi, functionName: "goal", args: [id], chainId: CHAIN_ID }) as const),
    query: { enabled: !!ids.data?.length, ...live },
  });
  const list = gs.data ?? [];
  const sec = useSecrets(list.flatMap((g) => [g.shares, g.target, g.reached].map((x) => ({ handle: x as Hex, contract: D.vault }))));
  const items = list.map((g, i) => {
    const sh = sec[i * 3]?.value;
    return {
      id: ids.data![i], n: i + 1, category: g.category, unlockAt: Number(g.unlockAt), checkedAt: Number(g.checkedAt), reachedHandle: g.reached as Hex,
      saved: sh === undefined || !m.supplyIndex ? undefined : (sh * m.supplyIndex) / RAY, target: sec[i * 3 + 1]?.value, reached: sec[i * 3 + 2]?.value,
    };
  });
  const total = ids.data === undefined ? undefined : items.reduce<bigint | undefined>((a, g) => (a === undefined || g.saved === undefined ? undefined : a + g.saved), ids.data.length === items.length ? 0n : undefined);
  return { items, total, loading: ids.isLoading || (gs.isLoading && !!ids.data?.length), failed: ids.isError || gs.isError };
}

export function usePolicies() {
  return useReadContract({ address: D.passport, abi: passportAbi, functionName: "policies", chainId: CHAIN_ID, query: { enabled: deployed, staleTime: 300_000 } });
}
