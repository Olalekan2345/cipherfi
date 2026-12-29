import { parseEventLogs, type Address } from "viem";
import { passportAbi } from "@/generated/abis";
import { D } from "./contracts";
import { span } from "./format";
import type { Flow } from "./flow";
type Attestation = { verifier: Address; policyId: number; status: number; issuedAt: number; expiresAt: number };
/** The contracts take answers up to an hour old. Ten minutes are kept in hand for encrypting and confirming. */
const FRESH = 50 * 60;

/** An answer from the caller's Passport made out to one contract. A recent one is used again, since Passport allows one per 10 minutes. */
export async function proofFor(x: Flow, verifier: Address, policyId: number): Promise<bigint> {
  const now = Math.floor(Date.now() / 1000);
  const ids = (await x.read<readonly bigint[]>({ address: D.passport, abi: passportAbi, functionName: "bySubject", args: [x.address] })).slice(-15).reverse();
  const all = await Promise.all(ids.map((id) => x.read<Attestation>({ address: D.passport, abi: passportAbi, functionName: "attestation", args: [id] })));
  const i = all.findIndex((a) => a.verifier.toLowerCase() === verifier.toLowerCase() && a.policyId === policyId && a.status === 2 && a.issuedAt > now - FRESH && a.expiresAt > now + 600);
  if (i >= 0) return ids[i];
  const next = Number(await x.read<number>({ address: D.passport, abi: passportAbi, functionName: "nextIssueAt", args: [x.address, verifier] }));
  if (next > now) throw new Error(`Your Passport answered a different question here a moment ago. To stop anyone probing your numbers it waits before the next one. Try again in ${span(next - now)}.`);
  const rc = await x.send("Answer with your Passport", { address: D.passport, abi: passportAbi, functionName: "issue", args: [verifier, BigInt(policyId), 3600] });
  const log = parseEventLogs({ abi: passportAbi, eventName: "Issued", logs: rc.logs })[0];
  if (!log) throw new Error("The Passport answer wasn't found in the transaction.");
  return log.args.id;
}
