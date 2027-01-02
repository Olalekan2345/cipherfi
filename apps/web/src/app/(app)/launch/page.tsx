"use client";
import { useEffect, useSyncExternalStore } from "react";
import { Gate, Page } from "@/components/Shell";
import { CoinView } from "@/components/launch/CoinView";
import { LaunchForm } from "@/components/launch/LaunchForm";
import { List } from "@/components/launch/List";
import { Note } from "@/components/ui";
import { HIDDEN_COINS } from "@/lib/config";
import { hasLaunch } from "@/lib/contracts";
import { useAccount } from "@/lib/data";

const watch = (f: () => void) => { window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); };

export default function LaunchPage() {
  return <Page app="launch">{hasLaunch ? <Gate app="launch"><Body /></Gate> : <Note tone="warn">This part isn&apos;t on BNB testnet yet. Everything else works as before.</Note>}</Page>;
}
/** The address bar says which token is open, so a link to one works and the back button does what people expect. */
function Body() {
  const { address } = useAccount(), hash = useSyncExternalStore(watch, () => window.location.hash.slice(1), () => ""), id = /^[1-9]\d{0,9}$/.test(hash) ? BigInt(hash) : undefined;
  useEffect(() => { window.scrollTo(0, 0); }, [hash]);
  if (!address) return null;
  if (hash === "new") return <div className="grid gap-5"><a href="#all" className="w-fit font-semibold underline underline-offset-4">All tokens</a><LaunchForm key={address} /></div>;
  if (id && HIDDEN_COINS.includes(Number(id))) return <Note>CipherFi doesn&apos;t show this token. It still exists on BNB testnet. <a href="#all" className="font-semibold underline underline-offset-2">See the others</a></Note>;
  return id ? <CoinView key={`${address}${id}`} id={id} me={address} /> : <List me={address} />;
}
