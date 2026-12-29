/**
 * Contracts number every item across all accounts, so a person's first goal can be number 7 there. The app shows
 * each account its own count instead: an item's place on that account's list, starting at 1. The contract's
 * number is only for calls. An item shared by two people can have a different number for each of them.
 */
export function nth(list: readonly bigint[] | undefined, id: bigint): number | undefined {
  const i = list?.indexOf(id) ?? -1;
  return i < 0 ? undefined : i + 1;
}
/** Loans you gave and loans you took are on separate tabs, so each side starts at 1. Oldest first. */
export function loanNumbers(lenders: readonly string[], me: string): number[] {
  let gave = 0, took = 0;
  return lenders.map((l) => (l.toLowerCase() === me.toLowerCase() ? ++gave : ++took));
}
/** "#2 " before other text, or nothing while the number isn't known. */
export const tag = (n?: number) => (n ? `#${n} ` : "");
