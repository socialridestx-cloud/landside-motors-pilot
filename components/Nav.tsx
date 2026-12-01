"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const MORE = [
  { href: "/vin", label: "VIN check" },
  { href: "/how-it-works", label: "How it works" },
];

export function Nav() {
  const path = usePathname();
  return (
    <header className="nav">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="Landside Motors home">
          <span className="brand-mark" aria-hidden>L</span>
          LANDSIDE <small>MOTORS</small>
        </Link>
        <nav className="nav-links" aria-label="Secondary">
          {MORE.map((l) => (
            <Link key={l.href} href={l.href} aria-current={path.startsWith(l.href) ? "page" : undefined}>{l.label}</Link>
          ))}
        </nav>
        <Link href="/inventory" className="btn btn-ghost" aria-current={path.startsWith("/inventory") || path.startsWith("/cars") ? "page" : undefined}>Browse cars</Link>
        <Link href="/sell" className="btn btn-primary" aria-current={path.startsWith("/sell") ? "page" : undefined}>Sell my car</Link>
      </div>
    </header>
  );
}
