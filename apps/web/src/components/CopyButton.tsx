"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, cx } from "./ui";

/** Copies text and says so for a moment, or says that the browser refused. */
export function CopyButton({ text, label, done, blocked, kind, className }: { text: string; label: string; done: string; blocked: string; kind?: "primary" | "secondary"; className?: string }) {
  const [said, setSaid] = useState<"copied" | "blocked">();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    clearTimeout(timer.current);
    try { await navigator.clipboard.writeText(text); setSaid("copied"); } catch { setSaid("blocked"); }
    timer.current = setTimeout(() => setSaid(undefined), 2_500);
  };
  const copied = said === "copied";
  return (
    <>
      <Button kind={kind} onClick={() => void copy()} className={cx(className, copied && "border-ok! bg-ok! text-white!")}>{copied ? <Check size={17} strokeWidth={3} aria-hidden /> : <Copy size={16} aria-hidden />}{copied ? done : label}</Button>
      <p role="status" className={said === "blocked" ? "px-4 text-[13px] leading-snug text-bad" : "sr-only"}>{copied ? done : said && blocked}</p>
    </>
  );
}
