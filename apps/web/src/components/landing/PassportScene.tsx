import Image from "next/image";
import type { CSSProperties } from "react";
import { cx } from "@/lib/cx";
import phones from "@/art/phones.webp";
import { Seen, Track } from "./Motion";
import s from "./landing.module.css";

/** Two phones on stone: yours on the left, theirs on the right. Then the name becomes a window onto the same picture. */
export function PassportScene() {
  return (
    <>
      <section data-tone="dark" className="dark relative z-30 h-[100svh] min-h-[640px] overflow-clip bg-ink" aria-labelledby="passport">
        <Image src={phones} alt="Two phones side by side. Yours asks whether to answer the question 'Is your collateral at least $500?'. Theirs shows only the answer, yes." fill sizes="100vw" className="object-cover object-[62%_50%]" />
        <div className="absolute inset-0 bg-linear-to-t from-ink via-ink/25 to-transparent lg:bg-linear-to-tr lg:from-ink/90 lg:via-ink/0" />
        <Seen className="absolute inset-x-5 bottom-10 sm:inset-x-10 lg:bottom-14">
          <h2 id="passport" className="text-[clamp(60px,10.5vw,176px)] leading-[0.9] tracking-[-0.025em]"><span className="enter thin block">Capital</span><span className="enter block font-extrabold" style={{ "--d": "90ms" } as CSSProperties}>Passport</span></h2>
          <p className="enter mt-6 max-w-[38ch] text-lg leading-snug text-text/85 sm:text-2xl" style={{ "--d": "200ms" } as CSSProperties}>Show you can pay without showing your money. You agree to one question. They see yes or no.</p>
        </Seen>
      </section>
      <Track data-tone="light" className={cx("z-30 bg-bg", s.window)} aria-hidden>
        <div className="sticky top-0 grid h-[100svh] content-center overflow-clip"><p className={s.giant} style={{ "--art": `url(${phones.src})` } as CSSProperties}>Passport</p></div>
      </Track>
    </>
  );
}
