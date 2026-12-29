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
  BadProof: "That Passport answer belongs to someone else, or answers a different question.",
  StaleProof: "That Passport answer is more than an hour old. Issue a new one and try again.",
  AlreadyDelegatedOrRevokedInSameBlock: "Access was changed a moment ago. Wait a few seconds and try again.",
  NotDelegatedYet: "That access has already ended.",
  SenderCannotBeDelegate: "That is your own wallet. Choose someone else's.",
  BadPair: "Pick two different assets.",
  ERC7984UnauthorizedSpender: "The contract isn't approved to move this token yet.",
  ERC20InsufficientBalance: "You don't have enough of the public token.",
  HCUTransactionLimitExceeded: "This needs more encrypted computation than one transaction allows.",
  HCUBlockLimitExceeded: "The network's encrypted computation is full for this block. Try again.",
};

/** The message and every cause behind it, because wallets and SDKs wrap the real reason. */
function whole(e: unknown): string {
  let m = "";
  for (let c = e as Error | undefined, i = 0; c && i < 7; c = c.cause as Error | undefined, i++) m += ` ${String(c.message ?? c).toLowerCase()}`;
  return m;
}
const full = (e: unknown) => whole(e).includes("txpool is full");

/**
 * The server a wallet sends through can refuse a transaction because its waiting list is full, then take the same one
 * seconds later. Nothing was sent, so the wallet is asked again, at most twice. Any other error passes straight through.
 */
export async function sendAgain<T>(ask: (again: boolean) => Promise<T>, pause = 2_000): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await ask(i > 0); } catch (e) { if (i === 2 || !full(e)) throw e; }
    await new Promise((r) => setTimeout(r, pause));
  }
}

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
  const m = `${msg.toLowerCase()}${whole(e)}`;
  if (/user (rejected|denied)|rejected the request/.test(m)) return "You cancelled in your wallet. Nothing was sent.";
  if (full(e)) return "The server your wallet uses for BNB testnet is full. Nothing was sent. Try again, or set the network's RPC URL in your wallet to https://bsc-testnet.bnbchain.org.";
  if (m.includes("insufficient funds")) return "Not enough testnet BNB for gas. Get some from the official faucet.";
  if (/not authorized|not allowed|acl/.test(m)) return "This wallet doesn't have permission to decrypt that value.";
  if (/relayer|gateway|kms/.test(m)) return "Zama's relayer didn't answer. Wait a minute and try again.";
  if (/time(d )?out|failed to fetch|fetch failed|network/.test(m)) return "The network didn't answer. Check your connection and try again.";
  if (m.includes("encryption failed")) return "Your device couldn't finish the encryption. Nothing was sent. Close heavy tabs and try again.";
  return msg.split("\n")[0].slice(0, 200);
}
