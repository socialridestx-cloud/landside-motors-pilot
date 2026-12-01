import type { Metadata } from "next";
import { list } from "@/lib/store";
import type { InventoryCar } from "@/lib/types";

export const metadata: Metadata = { title: "Credits & data sources" };
export const dynamic = "force-dynamic";

export default async function Credits() {
  const cars = await list<InventoryCar>("inventory", (c) => c.photoIsModel);
  const credits = new Map<string, { car: string; by: string; url: string | null; license: string | null }>();
  for (const c of cars) for (const p of c.photos) if (p.credit) credits.set(p.url, { car: `${c.make} ${c.model}`, by: p.credit, url: p.creditUrl ?? null, license: p.license ?? null });
  return (
    <div className="wrap">
      <div className="page-head"><span className="eyebrow">Credits</span><h1>Data sources and credits</h1></div>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card stack">
          <h2 style={{ fontSize: 22 }}>Data</h2>
          <ul className="small" style={{ color: "var(--bone-2)" }}>
            <li>VIN decoding: NHTSA vPIC API (public, no key).</li>
            <li>Recalls: NHTSA Recalls API, model-year level.</li>
            <li>Comparable listings: MarketCheck Price API when configured; otherwise generated sample listings, labeled as sample data.</li>
            <li>Vehicle history: sample data (NMVTIS providers such as VinAudit require a commercial agreement).</li>
            <li>Texas title guidance: summarized from TxDMV. Map, photo and AI outputs are estimates, not appraisals.</li>
            <li>AI: Google Gemini API, free tier (photo review: gemini-3.5-flash-lite; text: gemini-3.1-flash-lite) for the photo review, offer explanations, negotiation wording and the help assistant. Prices and negotiation limits are fixed code.</li>
            <li>Repair-cost ranges: team estimates of typical Dallas–Fort Worth independent-shop prices, not quotes.</li>
          </ul>
        </section>
        <section className="card stack">
          <h2 style={{ fontSize: 22 }}>Sample cars in the sell demo</h2>
          <ul className="small" style={{ color: "var(--bone-2)" }}>
            <li>Damaged 2017 Toyota RAV4 Hybrid: photos by <a href="https://commons.wikimedia.org/wiki/File:2017_Toyota_Rav4_XLE_Hybrid_AWD-I_(36942402422).jpg" target="_blank" rel="noreferrer">Greg Gjerdingen</a>, CC BY 2.0, via Wikimedia Commons. Resized, license plate blurred, metadata removed.</li>
            <li>Clean 2026 Mazda CX-30: walkaround photos of a Landside fleet car taken by the project team. License plates blurred.</li>
          </ul>
        </section>
        <section className="card stack">
          <h2 style={{ fontSize: 22 }}>Model photos</h2>
          {credits.size === 0 ? <p className="muted">None.</p> : (
            <ul className="small" style={{ color: "var(--bone-2)" }}>
              {[...credits.values()].map((c) => <li key={c.car + c.by}>{c.car}: {c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.by}</a> : c.by}{c.license ? ` (${c.license})` : ""}, via Wikimedia Commons. Resized.</li>)}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
