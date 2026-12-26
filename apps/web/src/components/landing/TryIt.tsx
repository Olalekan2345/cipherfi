"use client";
import { useState, type CSSProperties } from "react";
import { Check, Lock, X } from "lucide-react";
import { cx } from "@/lib/cx";
import s from "./landing.module.css";

const ASK = 500;
/** A worked example that runs in the browser. It shows the idea; the real check runs on encrypted values in the contract. */
export function TryIt() {
  const [have, setHave] = useState(820);
  const yes = have >= ASK;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-card bg-surface p-6 sm:p-9">
        <p className="text-lg font-semibold text-muted">What you see</p>
        <p className="num mt-6 text-6xl font-extrabold tracking-[-0.045em] sm:text-7xl">${have.toLocaleString("en-US")}</p>
        <label htmlFor="have" className="mt-7 block text-[15px] font-semibold">Drag to change your example collateral</label>
        <input id="have" type="range" min={0} max={1000} step={10} value={have} onChange={(e) => setHave(Number(e.target.value))} className={cx(s.range, "mt-3 w-full")} style={{ "--v": `${have / 10}%` } as CSSProperties} aria-valuetext={`$${have}`} />
      </div>
      <div className="dark rounded-card bg-bg p-6 sm:p-9">
        <p className="text-lg font-semibold text-muted">What they see</p>
        <p className="mt-6 text-2xl leading-tight sm:text-3xl"><span className="thin">Is your collateral</span> <span className="font-extrabold">at least ${ASK}?</span></p>
        <p aria-live="polite" className={`mt-6 flex items-center gap-3 rounded-full px-6 py-4 text-2xl font-extrabold ${yes ? "bg-yellow text-ink" : "bg-raised text-text"}`}>{yes ? <Check size={26} aria-hidden /> : <X size={26} aria-hidden />}{yes ? "Yes, qualifies" : "No, does not qualify"}</p>
        <p className="mt-6 flex items-center gap-2 text-[15px] text-gold"><Lock size={15} aria-hidden />Your amount: <span aria-hidden className="stars" /><span className="sr-only">hidden</span></p>
      </div>
    </div>
  );
}
