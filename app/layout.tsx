import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./fonts.css";
import "./globals.css";

// The letters of the first screen, fetched together with the page.
const LETTERS = ["/fonts/gloock.woff2", "/fonts/newsreader.woff2", "/fonts/hanken.woff2"];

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
    <html lang="en">
      <head>
        {LETTERS.map((href) => <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />)}
      </head>
      <body>
        {children}
        {/* Private visitor stats in the Vercel dashboard (no cookies); see README, "Visitors". */}
        <Analytics />
      </body>
    </html>
  );
}
