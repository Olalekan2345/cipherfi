import type { CSSProperties } from "react";

/**
 * Words that arrive as asterisks and settle into letters. The letters are real text; the asterisks are CSS.
 * Put the plain sentence in the heading's aria-label, so it is read once and whole. `stay` keeps one letter hidden for good.
 */
export function Decode({ text, delay = 0, from = 0, stay }: { text: string; delay?: number; from?: number; stay?: number }) {
  const words = text.split(" ");
  const starts = words.map((_, w) => words.slice(0, w).reduce((n, x) => n + x.length + 1, 0));
  return (
    <span aria-hidden style={{ "--d": `${delay}ms` } as CSSProperties}>
      {words.map((word, w) => (
        <span key={w}>{w > 0 && " "}<span className="inline-block whitespace-nowrap">{[...word].map((c, k) => {
          const i = starts[w] + k;
          return <span key={k} className={i === stay ? "dc stay" : "dc"} style={{ "--i": from + i } as CSSProperties}>{c}</span>;
        })}</span></span>
      ))}
    </span>
  );
}
