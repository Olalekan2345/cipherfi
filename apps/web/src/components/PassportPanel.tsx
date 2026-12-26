"use client";
import Image from "next/image";
import Link from "next/link";
import { usePassports } from "@/lib/passport";
import { Card, Row } from "./ui";
import { useNow } from "./useNow";

export function PassportPanel() {
  const { mine, asked, loading } = usePassports();
  const now = useNow();
  const live = mine.filter((x) => x.status === 2 && x.expiresAt > now);
  return (
    <Card className="self-start">
      <div className="grid h-36 place-items-center rounded-lg border border-primary/20 bg-primary/5"><Image src="/brand/cipherfi-icon-dark.svg" alt="" width={84} height={84} /></div>
      <h2 className="mt-5 text-xl font-semibold">Capital Passport</h2>
      <p className="mt-1 text-sm text-muted">Prove you qualify without showing your collateral or debt.</p>
      <div className="my-4 divide-y divide-line border-y border-line">
        <Row label="Active proofs"><span className="num">{loading ? "…" : live.length}</span></Row>
        <Row label="People who can check"><span className="num">{loading ? "…" : new Set(live.map((x) => x.verifier)).size}</span></Row>
        <Row label="Requests waiting for you"><span className="num">{loading ? "…" : mine.filter((x) => x.status === 1).length}</span></Row>
        <Row label="Proofs given to you"><span className="num">{loading ? "…" : asked.filter((x) => x.status === 2 && x.expiresAt > now).length}</span></Row>
      </div>
      <Link href="/passport" className="flex min-h-11 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-on-primary hover:bg-primary/85">Open Passport</Link>
    </Card>
  );
}
