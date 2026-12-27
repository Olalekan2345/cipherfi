import { cx } from "@/lib/cx";

/** The BNB logo as vector shapes, so it stays sharp at headline size and on a tilted card. Decorative: size it with `className`. */
export function BnbCoin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 500 500" aria-hidden className={cx("block", className)}>
      <circle cx="250" cy="250" r="250" fill="#f3ba2f" />
      <path fill="#fff" d="M250 94l96.5 96.2-35.6 35.6L250 165l-60.9 60.8-35.6-35.6zM250 406l96.5-96.2-35.6-35.6L250 335l-60.9-60.8-35.6 35.6zM129.5 214.4l35.6 35.6-35.6 35.6L93.9 250zM250 214.4l35.6 35.6-35.6 35.6-35.6-35.6zM370.5 214.4l35.6 35.6-35.6 35.6-35.6-35.6z" />
    </svg>
  );
}
