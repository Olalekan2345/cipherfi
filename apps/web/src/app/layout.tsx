import type { Metadata, Viewport } from "next";
import { Quicksand, Urbanist } from "next/font/google";
import "./globals.css";

const urbanist = Urbanist({ subsets: ["latin"], variable: "--font-urbanist", display: "swap" });
const quicksand = Quicksand({ subsets: ["latin"], weight: "700", variable: "--font-quicksand", display: "swap", preload: false });
export const metadata: Metadata = {
  title: { default: "CipherFi: confidential finance on BNB Chain", template: "%s | CipherFi" },
  description: "Encrypt, pay, lend and prove what you can afford without showing what you have. Built with Zama FHE on BNB testnet.",
};
export const viewport: Viewport = { themeColor: "#ecedf5" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${urbanist.variable} ${quicksand.variable}`}><body>{children}</body></html>;
}
