"use client";
import Image from "next/image";
import Link from "next/link";
import { usePassports } from "@/lib/passport";
import art from "@/art/passport.webp";
import { Card, Row } from "./ui";
import { useNow } from "./useNow";

export function PassportPanel() {
  const { mine, asked, loading } = usePassports();
  const now = useNow();
  const live = mine.filter((x) => x.status === 2 && x.expiresAt > now);
  return (
    <Card className="self-start p-0! overflow-hidden">
      <div className="relative h-44"><Image src={art} alt="" fill sizes="(min-width: 1280px) 340px, 100vw" className="object-cover" /></div>
      <div className="p-5 sm:p-6">
      <h2 className="text-3xl leading-none"><span className="thin">Capital</span> <span className="font-extrabold">Passport</span></h2>
      <p className="mt-2 text-[15px] text-muted">Prove you qualify without showing your collateral or debt.</p>
      <div className="my-4 divide-y divide-line border-y border-line">
        <Row label="Active proofs"><span className="num">{loading ? "…" : live.length}</span></Row>
        <Row label="People who can check"><span className="num">{loading ? "…" : new Set(live.map((x) => x.verifier)).size}</span></Row>
        <Row label="Requests waiting for you"><span className="num">{loading ? "…" : mine.filter((x) => x.status === 1).length}</span></Row>
        <Row label="Proofs given to you"><span className="num">{loading ? "…" : asked.filter((x) => x.status === 2 && x.expiresAt > now).length}</span></Row>
      </div>
      <Link href="/passport" className="flex min-h-11 items-center justify-center rounded-full bg-primary text-[15px] font-bold text-on-primary hover:bg-primary/85">Open Passport</Link>
      </div>
    </Card>
  );
}
