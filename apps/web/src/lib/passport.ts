"use client";
import { useConnection, useReadContract, useReadContracts } from "wagmi";
import { passportAbi } from "@/generated/abis";
import { CHAIN_ID } from "./config";
import { D, deployed } from "./contracts";

const RECENT = 30; // anyone can send requests, so only the newest are loaded
export function usePassports() {
  const { address } = useConnection();
  const query = { enabled: deployed && !!address, refetchInterval: 15_000 };
  const s = useReadContract({ address: D.passport, abi: passportAbi, functionName: "bySubject", args: [address!], chainId: CHAIN_ID, query });
  const v = useReadContract({ address: D.passport, abi: passportAbi, functionName: "byVerifier", args: [address!], chainId: CHAIN_ID, query });
  const sIds = (s.data ?? []).slice(-RECENT).reverse(), vIds = (v.data ?? []).slice(-RECENT).reverse();
  const all = useReadContracts({
    allowFailure: false,
    contracts: [...sIds, ...vIds].map((id) => ({ address: D.passport, abi: passportAbi, functionName: "attestation", args: [id], chainId: CHAIN_ID }) as const),
    query: { enabled: sIds.length + vIds.length > 0, refetchInterval: 15_000 },
  });
  const rows = (all.data ?? []).map((a, i) => ({ ...a, id: [...sIds, ...vIds][i], mine: i < sIds.length }));
  return { mine: rows.filter((r) => r.mine), asked: rows.filter((r) => !r.mine), loading: s.isLoading || v.isLoading || all.isLoading, failed: s.isError || v.isError || all.isError };
}
export type PassportRow = ReturnType<typeof usePassports>["mine"][number];
