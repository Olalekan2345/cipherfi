import Image from "next/image";
import type { Face } from "./useCoins";
import { cx } from "@/lib/cx";

const TONES = ["bg-yellow text-ink", "bg-[#ff7a59] text-ink", "bg-[#6f8bff] text-ink", "bg-ink text-white"];
/** A token's picture, or a coin with its first letters. Decorative: the name is always beside it. */
export function CoinPicture({ face, size = 56, className }: { face: Face; size?: number; className?: string }) {
  if (face.picture) return <Image src={face.picture} alt="" width={size} height={size} unoptimized className={cx("shrink-0 rounded-full bg-raised object-cover", className)} style={{ width: size, height: size }} />;
  const tone = TONES[[...face.symbol].reduce((s, c) => s + c.charCodeAt(0), 0) % TONES.length];
  return <span aria-hidden className={cx("grid shrink-0 place-items-center rounded-full font-extrabold", tone, className)} style={{ width: size, height: size, fontSize: size * 0.34 }}>{face.symbol.slice(0, 2)}</span>;
}
