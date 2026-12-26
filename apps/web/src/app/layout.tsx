import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
export const metadata: Metadata = {
  title: { default: "CipherFi: confidential finance on BNB Chain", template: "%s | CipherFi" },
  description: "Encrypt, pay, lend and prove what you can afford without showing what you have. Built with Zama FHE on BNB testnet.",
};
export const viewport: Viewport = { themeColor: "#101114" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={inter.variable}><body>{children}</body></html>;
}
