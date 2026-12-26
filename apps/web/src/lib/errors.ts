import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, decodeErrorResult, type Hex } from "viem";
import { errorsAbi } from "@/generated/abis";

const BY_NAME: Record<string, string> = {
  NotAuthorized: "This wallet isn't allowed to do that.",
  TooSoon: "Too early. This can only run after its waiting period.",
  StalePrice: "The BNB price feed is out of date, so this is paused until Chainlink updates it.",
  BadPolicy: "That policy is no longer available.",
  BadRequest: "That request can't be used. It may already be answered, or its duration is out of range.",
  CoolingDown: "You already gave this verifier an answer in the last 10 minutes. The pause stops people from probing your exact numbers.",
  NotValid: "This attestation has expired or was revoked.",
  Locked: "This goal is still locked.",
  BadGoal: "That goal doesn't exist, or hasn't been checked yet.",
  WrongState: "That was already settled or cancelled.",
  BadInput: "Check the addresses, asset and dates.",
  BadMandate: "Check the schedule, goal and recipient.",
  NotDue: "This strategy isn't due yet, or it is stopped.",
  Expired: "The quote expired. Try again.",
  BadPair: "Pick two different assets.",
  ERC7984UnauthorizedSpender: "The contract isn't approved to move this token yet.",
  ERC20InsufficientBalance: "You don't have enough of the public token.",
  HCUTransactionLimitExceeded: "This needs more encrypted computation than one transaction allows.",
  HCUBlockLimitExceeded: "The network's encrypted computation is full for this block. Try again.",
};

/** One plain sentence for any wallet, RPC, contract or relayer error. */
export function explain(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled in your wallet. Nothing was sent.";
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (rev) {
      let name = rev.data?.errorName;
      if (!name && rev.raw) try { name = decodeErrorResult({ abi: errorsAbi, data: rev.raw as Hex }).errorName; } catch { /* not one of ours */ }
      if (name && BY_NAME[name]) return BY_NAME[name];
      return name || rev.reason ? `The contract refused: ${name ?? rev.reason}.` : "The contract refused this step. Nothing changed.";
    }
  }
  const msg = (e as { shortMessage?: string })?.shortMessage ?? (e as Error)?.message ?? String(e);
  // The SDK wraps the real reason, so the checks below read the whole cause chain.
  let m = msg.toLowerCase();
  for (let c = (e as Error)?.cause as Error | undefined, i = 0; c && i < 6; c = c.cause as Error | undefined, i++) m += ` ${String(c.message).toLowerCase()}`;
  if (/user (rejected|denied)|rejected the request/.test(m)) return "You cancelled in your wallet. Nothing was sent.";
  if (m.includes("txpool is full")) return "BNB testnet is congested and didn't take the transaction. Nothing was sent. Try again in a moment.";
  if (m.includes("insufficient funds")) return "Not enough testnet BNB for gas. Get some from the official faucet.";
  if (/not authorized|not allowed|acl/.test(m)) return "This wallet doesn't have permission to decrypt that value.";
  if (/relayer|gateway|kms/.test(m)) return "Zama's relayer didn't answer. Wait a minute and try again.";
  if (/time(d )?out|failed to fetch|fetch failed|network/.test(m)) return "The network didn't answer. Check your connection and try again.";
  if (m.includes("encryption failed")) return "Your device couldn't finish the encryption. Nothing was sent. Close heavy tabs and try again.";
  return msg.split("\n")[0].slice(0, 200);
}
