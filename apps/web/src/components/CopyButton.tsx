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

/** A round button that copies text and turns into a tick for a moment. */
export function CopyIcon({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState<"Copied" | "Your browser blocked copying">(), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    clearTimeout(timer.current);
    try { await navigator.clipboard.writeText(text); setSaid("Copied"); } catch { setSaid("Your browser blocked copying"); }
    timer.current = setTimeout(() => setSaid(undefined), 2_500);
  };
  const ok = said === "Copied";
  return (
    <span className="relative inline-flex">
      <button type="button" aria-label={label} title={label} onClick={() => void copy()} className={cx("grid size-11 place-items-center rounded-full transition-colors", ok ? "bg-ok text-white" : "text-muted hover:bg-raised hover:text-text")}>{ok ? <Check size={17} strokeWidth={3} aria-hidden /> : <Copy size={16} aria-hidden />}</button>
      <span role="status" className={said ? "pointer-events-none absolute -top-8 right-0 z-10 whitespace-nowrap rounded-full bg-ink px-3 py-1 text-[13px] font-semibold text-white" : "sr-only"}>{said}</span>
    </span>
  );
}
