import { isAddress, type Address, type Hex } from "viem";
/**
 * Lets someone add their own wallet to a payroll without a server: they sign a free message and send the admin a link.
 * The link holds a name and a wallet, never an amount. It sits after the # so websites and logs never receive it.
 */
export type Reply = { name: string; wallet: Address; admin: Address; day: string; sig: Hex };
export const message = (r: Omit<Reply, "sig">) => `CipherFi payroll\n\nPlease pay me at this wallet. Signing is free and moves nothing.\n\nName: ${r.name}\nWallet: ${r.wallet}\nPayroll of: ${r.admin}\nDate: ${r.day}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const cleanName = (s: string) => s.replace(/[\p{C}\u2028\u2029]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60); // one line, so a name can't imitate the other lines

export const inviteLink = (origin: string, admin: string) => `${origin}/payroll#for=${admin}`;
export function replyLink(origin: string, r: Reply) {
  const bytes = new TextEncoder().encode(JSON.stringify([r.name, r.wallet, r.admin, r.day, r.sig]));
  return `${origin}/payroll#join=${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}
/** Reads what follows the # of a payroll link. */
export function fromHash(hash: string): { invite?: Address; reply?: Reply } {
  const invite = /[#&]for=(0x[0-9a-fA-F]{40})\b/.exec(hash)?.[1];
  return { invite: invite && isAddress(invite) ? invite : undefined, reply: readReplies(hash)[0] };
}
/** Every reply in a pasted text, so an admin can paste a whole chat. */
export function readReplies(text: string): Reply[] {
  return [...text.matchAll(/join=([\w-]{100,4000})/g)].flatMap((m) => {
    try {
      const a = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))) as unknown;
      if (!Array.isArray(a) || a.length !== 5 || !a.every((x) => typeof x === "string")) return [];
      const [name, wallet, admin, day, sig] = a as string[];
      return isAddress(wallet) && isAddress(admin) && /^0x([0-9a-f]{2})+$/i.test(sig) && name === cleanName(name) && /^\d{4}-\d\d-\d\d$/.test(day) ? [{ name, wallet, admin, day, sig: sig as Hex }] : [];
    } catch { return []; }
  });
}
