import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./fonts.css";
import "./globals.css";

// The letters of the first screen, fetched together with the page.
const LETTERS = ["/fonts/gloock-basic.woff2", "/fonts/newsreader-basic.woff2", "/fonts/hanken-basic.woff2"];

// The first screen of the home page is laid out first (globals.css, .first), the rest right after it is shown.
// Not for a visit that starts further down (a link to a section, a reload, the back button): that needs the whole page.
const FIRST = `var n=performance.getEntriesByType("navigation")[0];if(!location.hash&&n&&n.type==="navigate"){var d=document.documentElement,o=function(){d.classList.remove("first")};d.classList.add("first");try{new PerformanceObserver(o).observe({type:"paint",buffered:true})}catch(e){}addEventListener("DOMContentLoaded",function(){setTimeout(o,300)})}`;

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
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST }} />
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
