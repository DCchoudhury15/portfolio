import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./fonts.css";
import "./globals.css";

// The home page's first screen comes first: only it is laid out, with the few letters inside the page (first-letters.css).
// Once its two pictures and the whole fonts are there, or when someone touches the page, the class goes and the rest follows.
// Not for a visit that starts further down (a link to a section, a reload, the back button): that needs the whole page.
// The fonts are not announced with <link rel="preload">: Chrome then shows nothing until they arrive or 100 ms have passed.
const FIRST = `(function(){var d=document.documentElement,n=performance.getEntriesByType("navigation")[0],names=["Gloock","Newsreader","Hanken Grotesk"],
load=function(more,letter){return Promise.all(names.map(function(f){return document.fonts.load("1em '"+f+more+"'",letter)})).catch(function(){})};
if(location.pathname!=="/"||location.hash||!n||n.type!=="navigate"){load("","Z");return}
d.classList.add("first");load(" First","a");var on=["scroll","wheel","touchmove","pointerdown","keydown"],off=function(){d.classList.remove("first");on.forEach(function(e){removeEventListener(e,off)})};
on.forEach(function(e){addEventListener(e,off,{passive:true})});setTimeout(off,2000);addEventListener("load",off);
var pics=new Promise(function(r){var k=0;try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(/-first\\.avif|\\/me[-.]/.test(e.name)&&++k===2)r()})}).observe({type:"resource",buffered:true})}catch(e){r()}});
requestAnimationFrame(function(){setTimeout(function(){Promise.all([load("","Z"),pics]).then(function(){requestAnimationFrame(function(){requestAnimationFrame(off)})})})})})()`;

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
      </head>
      <body>
        {children}
        {/* Private visitor stats in the Vercel dashboard (no cookies); see README, "Visitors". */}
        <Analytics />
      </body>
    </html>
  );
}
