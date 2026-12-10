import type { Metadata, Viewport } from "next";
import { Gloock, Hanken_Grotesk, Newsreader } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const display = Gloock({ weight: "400", subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-body", display: "swap" });
const ui = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-ui", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://divyanshuchoudhury.vercel.app"),
  alternates: { canonical: "/" },
  title: "Divyanshu Choudhury · Systems & DevOps engineer",
  description:
    "Systems and DevOps engineer and open-source contributor from Jabalpur. Linux, containers, Kubernetes, CI/CD and observability.",
  openGraph: {
    title: "Divyanshu Choudhury · Systems & DevOps engineer",
    description: "I build observability and infrastructure tools and contribute to CPython, OpenTelemetry, Jaeger and conda.",
    type: "website",
    url: "/",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0a0d",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${ui.variable}`}>
      <body>
        {children}
        {/* Private visitor stats in the Vercel dashboard (no cookies); see README, "Visitors". */}
        <Analytics />
      </body>
    </html>
  );
}
