import Image, { type StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import bnb from "@/art/tokens/bnb.webp";
import usdc from "@/art/tokens/usdc.webp";
import usdt from "@/art/tokens/usdt.webp";
import { cx } from "@/lib/cx";

const PUBLIC: Record<string, StaticImageData> = { USDCMock: usdc, tUSDT: usdt, tBNBx: bnb, tBNB: bnb };
const PRIVATE: Record<string, StaticImageData> = { cUSDC: usdc, ctUSDT: usdt, ctBNB: bnb };

/** A token's logo. Encrypted tokens carry a small lock, so cUSDC never looks like USDC. Decorative: the name is always beside it. */
export function TokenIcon({ symbol, size = 20, className }: { symbol: string; size?: number; className?: string }) {
  const art = PRIVATE[symbol] ?? PUBLIC[symbol], badge = Math.max(10, Math.round(size * 0.48));
  if (!art) return null;
  return (
    <span aria-hidden className={cx("relative inline-block shrink-0 align-middle", className)} style={{ width: size, height: size }}>
      <Image src={art} alt="" width={size} height={size} className="size-full object-contain" />
      {symbol in PRIVATE && <span className="absolute -bottom-0.5 -right-1 grid place-items-center rounded-full bg-yellow text-ink ring-1 ring-ink/70" style={{ width: badge, height: badge }}><Lock size={badge * 0.62} strokeWidth={3} /></span>}
    </span>
  );
}
/** Logo and name together. */
export function Token({ symbol, size = 18, children }: { symbol: string; size?: number; children?: ReactNode }) {
  return <span className={cx("inline-flex items-center whitespace-nowrap align-top", symbol in PRIVATE ? "gap-2" : "gap-1.5")}><TokenIcon symbol={symbol} size={size} />{children ?? symbol}</span>;
}
/** The token a sentence such as "Send cUSDC to 2 people" is about. */
export const symbolIn = (text: string) => /\b(cUSDC|ctUSDT|ctBNB|USDCMock|tUSDT|tBNBx)\b/.exec(text)?.[1];
