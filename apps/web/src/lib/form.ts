import { ASSETS } from "./contracts";
import { checkAddress } from "./format";
/** Shared wording for the forms on the newer pages. */
export const ASSET_OPTIONS = ASSETS.map((x) => [x.key, x.symbol] as [string, string]);
export const amountError = (v: bigint | null | undefined, have?: bigint) => (v === null ? "Enter a positive amount with up to 6 decimals." : v && have !== undefined && v > have ? "More than you have." : undefined);
export const addressError = (t: string, me?: string) => { const a = checkAddress(t); return t && !a ? "That isn't a wallet address." : a && a.toLowerCase() === me?.toLowerCase() ? "That is your own wallet." : undefined; };
