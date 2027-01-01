"use client";
import { useCallback, useRef, useState } from "react";
import { parseEventLogs, type Abi, type Address, type Hex, type TransactionReceipt } from "viem";
import { useConnection, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { errorsAbi, tokenAbi } from "@/generated/abis";
import { usePrivacy } from "@/components/Privacy";
import { CHAIN_ID } from "./config";
import { assetByToken } from "./contracts";
import { explain, sendAgain } from "./errors";
import { fmt } from "./format";
import { conclude, remember } from "./log";

export type Link = { label: string; hash: Hex };
/** `secret` marks a note that says what was decrypted, so it disappears when values are hidden. */
export type Outcome = { note: string; empty?: boolean; secret?: boolean };
export type FlowState = { status: "idle" | "working" | "done" | "empty" | "error"; stage?: string; note?: string; secret?: boolean; links: Link[] };
export type Call = { address: Address; abi: Abi | readonly unknown[]; functionName: string; args?: readonly unknown[] };
type Enc = { type: "euint64"; value: bigint };

export type Flow = {
  address: Address;
  stage: (s: string) => void;
  read: <T>(c: Call) => Promise<T>;
  send: (label: string, c: Call) => Promise<TransactionReceipt>;
  encrypt: (contract: Address, values: bigint[]) => Promise<{ handles: Hex[]; proof: Hex }>;
  /** Time-limited permission for a CipherFi contract to move one confidential token. Skipped when active. */
  allow: (token: Address, spender: Address, name: string, days?: number) => Promise<void>;
  /** Decrypts what really moved. A transaction can confirm and still move nothing, by design. */
  settle: (rc: TransactionReceipt, token: Address, whyNothing: string, side?: "in" | "out") => Promise<Outcome>;
  openPublic: (handle: Hex) => Promise<{ value: bigint; proof: Hex }>;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useFlow() {
  const [state, setState] = useState<FlowState>({ status: "idle", links: [] });
  const { address, chainId } = useConnection();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const { mutateAsync: write } = useWriteContract();
  const { mutateAsync: switchChain } = useSwitchChain();
  const { read: decrypt, reveal, visible, hold } = usePrivacy();
  const sdk = useZamaSDK();
  const qc = useQueryClient();
  const busy = useRef(false);

  const run = useCallback(async (fn: (f: Flow) => Promise<Outcome | string>) => {
    if (busy.current) return;
    busy.current = true;
    const release = hold();
    const links: Link[] = [];
    const stage = (s: string) => setState({ status: "working", stage: s, links: [...links] });
    try {
      if (!address || !client) throw new Error("Connect a wallet first.");
      let onChain = chainId === CHAIN_ID;
      const read: Flow["read"] = (c) => client.readContract(c as never) as never;
      const send: Flow["send"] = async (label, c) => {
        if (!onChain) { stage("Switch your wallet to BNB testnet"); await switchChain({ chainId: CHAIN_ID }); onChain = true; }
        stage(`${label}: checking`);
        await client.simulateContract({ ...c, abi: [...(c.abi as Abi), ...errorsAbi], account: address } as never);
        // FHE calls can cost more when mined than when estimated: Zama meters work per block, so a slot that was
        // warm can be cold. An exact estimate then runs out of gas. Unused gas is refunded.
        const gas = ((await client.estimateContractGas({ ...c, account: address } as never)) * 13n) / 10n;
        const hash = await sendAgain((again) => {
          stage(again ? `Your wallet's server was full, so nothing was sent. ${label}: confirm again in your wallet` : `${label}: confirm in your wallet`);
          return write({ ...c, gas, chainId: CHAIN_ID } as never);
        });
        links.push({ label, hash });
        remember(address, label, hash);
        stage(`${label}: waiting for BNB testnet`);
        const rc = await client.waitForTransactionReceipt({ hash, timeout: 180_000 });
        if (rc.transactionHash === hash) conclude(address, hash, rc.status); // differs when the wallet replaced or cancelled it
        if (rc.status !== "success") throw new Error(`${label} failed on chain. Open the transaction for details.`);
        return rc;
      };
      const flow: Flow = {
        address, stage, read, send,
        encrypt: async (contract, values) => {
          stage("Encrypting on your device");
          const r = await sdk.encrypt({ values: values.map((value): Enc => ({ type: "euint64", value })), contractAddress: contract, userAddress: address });
          return { handles: r.encryptedValues as Hex[], proof: r.inputProof as Hex };
        },
        allow: async (token, spender, name, days = 30) => {
          if (await read<boolean>({ address: token, abi: tokenAbi, functionName: "isOperator", args: [address, spender] })) return;
          const until = Math.floor(Date.now() / 1000) + days * 86400;
          await send(`Allow ${name} to use ${assetByToken(token)?.symbol ?? "this token"} for ${days} days`, { address: token, abi: tokenAbi, functionName: "setOperator", args: [spender, until] });
        },
        settle: async (rc, token, whyNothing, side = "out") => {
          const me = address.toLowerCase();
          const log = parseEventLogs({ abi: tokenAbi, eventName: "ConfidentialTransfer", logs: rc.logs })
            .find((l) => l.address.toLowerCase() === token.toLowerCase() && (side === "in" ? l.args.to : l.args.from)?.toLowerCase() === me);
          if (!log) return { note: "Confirmed." };
          if (!visible) stage("Confirmed. Sign the free message in your wallet to see what moved");
          if (!(await reveal())) return { note: "Confirmed. Reveal your values to see what moved." };
          stage("Confirmed. Zama is computing the encrypted result");
          for (let i = 0; i < 8; i++) {
            try {
              const v = await decrypt(log.args.amount as Hex, token);
              return v === 0n ? { note: whyNothing, empty: true, secret: true } : { note: `Settled: ${fmt(v, 6, 6)} ${assetByToken(token)?.symbol} ${side === "in" ? "received" : "moved"}.`, secret: true };
            } catch { await wait(4_000); }
          }
          return { note: "Confirmed. The encrypted result is taking longer than usual; your balances will update." };
        },
        openPublic: async (handle) => {
          stage("Getting the public result and its proof from Zama");
          let last: unknown;
          for (let i = 0; i < 10; i++) {
            try {
              const r = await sdk.decryption.decryptPublicValues([handle]);
              return { value: BigInt(r.clearValues[handle] as bigint), proof: r.decryptionProof as Hex };
            } catch (e) { last = e; await wait(4_000); }
          }
          throw last;
        },
      };
      const out = await fn(flow);
      const o = typeof out === "string" ? { note: out } : out;
      setState({ status: o.empty ? "empty" : "done", note: o.note, secret: o.secret, links: [...links] });
    } catch (e) {
      setState({ status: "error", note: explain(e), links: [...links] });
    } finally {
      busy.current = false;
      release();
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "private" && q.queryKey[0] !== "lot" });
    }
  }, [address, chainId, client, write, switchChain, decrypt, reveal, visible, hold, sdk, qc]);

  const shown: FlowState = state.secret && !visible ? { status: "done", note: "Confirmed. Reveal your values to see what moved.", links: state.links } : state;
  return { state: shown, run, busy: state.status === "working", reset: () => setState({ status: "idle", links: [] }) };
}
