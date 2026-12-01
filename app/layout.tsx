import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { ChatWidget } from "@/components/ChatWidget";

export const metadata: Metadata = {
  title: { default: "Landside Motors — See what affects your car's offer", template: "%s · Landside Motors" },
  description: "Add a few photos and see each visible finding, its repair estimate and how it changes the offer. A university class-project demo of an AI-assisted used-car dealer in Dallas.",
};
export const viewport: Viewport = { themeColor: "#08090b", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&family=Mona+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <div className="demo-banner" role="note">Class-project demo, not a real dealership. Prices use sample data; nothing is bought or paid.</div>
        <Nav />
        <main>{children}</main>
        <footer className="footer">
          <div className="wrap">
            <div style={{ maxWidth: 520 }}>
              <b style={{ color: "var(--bone)" }}>Landside Motors</b> is a university class-project demo. Offers are estimates, not appraisals.
              Google Gemini reads photos and writes explanations; prices and negotiation limits come from fixed code.
            </div>
            <div className="row" style={{ gap: 18 }}>
              <Link href="/how-it-works">How it works</Link>
              <Link href="/vin">VIN check</Link>
              <Link href="/credits">Credits &amp; data sources</Link>
              <Link href="/privacy">Photos &amp; privacy</Link>
              <Link href="/admin">Team dashboard</Link>
            </div>
          </div>
        </footer>
        <ChatWidget />
      </body>
    </html>
  );
}
