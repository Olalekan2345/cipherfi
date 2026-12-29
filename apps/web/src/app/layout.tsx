import type { Metadata, Viewport } from "next";
import { Tinos } from "next/font/google";
import "./globals.css";

// Times New Roman comes with Windows, macOS and iOS. Android and most Linux systems lack it and load Tinos, which has the same letter widths.
const tinos = Tinos({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-tinos", display: "swap", preload: false });
export const metadata: Metadata = {
  title: { default: "CipherFi: confidential finance on BNB Chain", template: "%s | CipherFi" },
  description: "Encrypt, pay, lend and prove what you can afford without showing what you have. Built with Zama FHE on BNB testnet.",
};
export const viewport: Viewport = { themeColor: "#ecedf5" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={tinos.variable}><body>{children}</body></html>;
}
