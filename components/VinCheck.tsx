"use client";
import { useState } from "react";
import Link from "next/link";
import { usd, cap } from "@/lib/format";

type R = { decode: { ok: boolean; vin: string; make: string | null; model: string | null; modelYear: number | null; trim: string | null; bodyClass: string | null; driveType: string | null; engine: string | null; fuelType: string | null; errorText: string | null }; recalls: { campaign: string; component: string; summary: string; remedy: string; reportDate: string }[]; market: { low: number; high: number; miles: number; isSample: boolean } | null };

export function VinCheck() {
  const [vin, setVin] = useState("");
  const [r, setR] = useState<R | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go(v = vin) {
    setErr(null); setBusy(true); setR(null);
    try {
      const res = await fetch(`/api/vin/${encodeURIComponent(v.trim().toUpperCase())}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setR(j);
    } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  const d = r?.decode;
  return (
    <div className="stack" style={{ gap: 20 }}>
      <form className="card row" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <input id="vin-input" className="input mono" style={{ flex: 1, minWidth: 220, fontSize: 18, letterSpacing: "0.08em" }} value={vin} onChange={(e) => setVin(e.target.value.toUpperCase())} maxLength={17} placeholder="17-character VIN" aria-label="VIN" />
        <button className="btn btn-primary" disabled={busy || vin.trim().length !== 17}>{busy ? "Checking…" : "Check VIN"}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setVin("1HGCM82633A004352"); void go("1HGCM82633A004352"); }}>Try an example</button>
      </form>
      {err && <div className="notice err">{err}</div>}
      {d && !d.ok && <div className="notice warn">NHTSA couldn&apos;t decode that VIN. {d.errorText} Double-check the characters (no I, O or Q).</div>}
      {d?.ok && (
        <div className="split">
          <div className="card stack">
            <span className="eyebrow">Decoded by NHTSA vPIC</span>
            <h2 style={{ fontSize: 30 }}>{d.modelYear} {d.make} {d.model}</h2>
            <dl className="specs">
              <div><dt>Trim</dt><dd>{d.trim ?? "—"}</dd></div>
              <div><dt>Body</dt><dd>{d.bodyClass ?? "—"}</dd></div>
              <div><dt>Engine</dt><dd>{d.engine ?? "—"}</dd></div>
              <div><dt>Drive</dt><dd>{d.driveType ?? "—"}</dd></div>
              <div><dt>Fuel</dt><dd>{d.fuelType ?? "—"}</dd></div>
              <div><dt>VIN</dt><dd className="mono small">{d.vin}</dd></div>
            </dl>
            {r?.market && <div className="panel"><span className="small muted">Rough retail range at ~{r.market.miles.toLocaleString()} mi{r.market.isSample ? " (sample data)" : ""}</span><div style={{ font: "700 24px/1.2 var(--display)", marginTop: 4 }}>{usd(r.market.low)} – {usd(r.market.high)}</div></div>}
            <Link href="/sell" className="btn btn-primary" style={{ justifySelf: "start" }}>Get a real offer for this car →</Link>
          </div>
          <div className="card stack">
            <span className="eyebrow">Recalls · NHTSA · model-year level</span>
            {r!.recalls.length === 0 ? <p className="muted">No recalls listed for this make, model and year.</p> : r!.recalls.map((x) => (
              <details key={x.campaign} className="panel">
                <summary style={{ cursor: "pointer" }}><b>{cap(x.component.toLowerCase())}</b> <span className="muted small">· {x.campaign}</span></summary>
                <p className="small" style={{ marginTop: 8 }}>{x.summary}</p>
                {x.remedy && <p className="small muted" style={{ marginTop: 6 }}>Remedy: {x.remedy}</p>}
              </details>
            ))}
            <p className="small muted">Model-year recalls may already be fixed on a given car. Check a specific VIN at <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">nhtsa.gov/recalls</a>.</p>
          </div>
        </div>
      )}
    </div>
  );
}
