import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader" });

export const metadata: Metadata = {
  title: { default: "Chouksey Kitchen", template: "%s · Chouksey Kitchen" },
  description: "Our family's meal plan",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#f4f4ef", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${inter.variable} ${newsreader.variable}`}><body>{children}</body></html>;
}
