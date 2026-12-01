"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { SellerView } from "@/lib/server";
import { usd, miles, human, cap, carName } from "@/lib/format";
import { PhotoPins } from "./PhotoPins";
import { Lightbox, type LbItem } from "./Lightbox";
import { Feedback } from "./Feedback";

const ZONE: Record<string, string> = { front: "front", rear: "rear", left: "driver side", right: "passenger side" };
const Sample = ({ on }: { on: boolean }) => (on ? <span className="sample-tag" title="Generated sample listings, not real ads">Sample data</span> : null);

export function OfferView({ id }: { id: string }) {
  const [v, setV] = useState<SellerView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [showNego, setShowNego] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [lb, setLb] = useState<{ items: LbItem[]; start: number } | null>(null);
  const [email, setEmail] = useState("");
  const [emailSaved, setEmailSaved] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);

  // "saved-<fixture>" is a labeled copy of an earlier live run, used only when the AI provider is down.
  const savedMode = id.startsWith("saved-");
  useEffect(() => {
    const url = id.startsWith("saved-") ? `/demo/${id.slice(6)}/saved-report.json` : `/api/sell/report/${id}`;
    fetch(url).then(async (r) => (r.ok ? setV(await r.json()) : setErr("We couldn't find this report.")));
  }, [id]);
  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" }); }, [v?.turns.length]);

  if (deleted) return <div className="wrap page-head"><h1>Your data is deleted</h1><p>Your photos, report, offer and messages are gone from our site. Copies already sent to Google&apos;s Gemini API are outside our control.</p><Link className="btn btn-primary" href="/">Back to home</Link></div>;
  if (err) return <div className="wrap page-head"><h1>Report not found</h1><p>{err}</p><Link className="btn btn-primary" href="/sell">Start a new estimate</Link></div>;
  if (!v) return <div className="wrap page-head"><span className="spinner" /> <p className="muted">Loading your report…</p></div>;

  const o = v.offer;
  const b = v.breakdown;
  const open = !savedMode && o && ["pending", "countered"].includes(o.status) && new Date(o.expiresAt) > new Date();
  const saved = (v as SellerView & { saved?: { capturedAt: string; note: string } }).saved;
  const sample = v.comps.some((c) => c.isSample);
  const expires = o ? new Date(o.expiresAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
  const photoById = new Map(v.photos.map((p) => [p.id, p]));
  const priced = v.findings.filter((f) => f.status !== "needs_inspection");
  const unpriced = v.findings.filter((f) => f.status === "needs_inspection");
  const unseen = v.coverage?.unseen ?? [];
  const preliminary = unseen.length > 0 || unpriced.length > 0;

  function openFinding(fid: string) {
    setSel(fid);
    const f = v!.findings.find((x) => x.id === fid);
    const items: LbItem[] = v!.findings.map((x) => ({ url: photoById.get(x.photoId)?.url ?? "", caption: `${cap(human(x.damageType))} on ${human(x.panel)} — ${x.description}`, box: x.bbox, badge: x.status === "needs_inspection" ? "Needs inspection" : undefined }));
    setLb({ items, start: Math.max(0, v!.findings.indexOf(f!)) });
  }
  function openPhoto(pid: string) {
    const items: LbItem[] = v!.photos.map((p) => ({ url: p.url, caption: cap(human(p.angle)) }));
    setLb({ items, start: Math.max(0, v!.photos.findIndex((p) => p.id === pid)) });
  }

  async function act(action: "accept" | "decline" | "human") {
    setBusy(true);
    const r = await fetch(`/api/offers/${o!.id}/action`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error);
    setV(j);
    setDeclining(false);
  }
  async function deleteMine() {
    setBusy(true);
    const r = await fetch(`/api/sell/submissions/${v!.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Couldn't delete. Please try again.");
    setDeleted(true);
  }
  async function flag(fid: string) {
    const r = await fetch("/api/sell/flag", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: v!.id, findingId: fid }) });
    if (r.ok) setV((cur) => cur && { ...cur, flags: [...cur.flags, fid] });
  }
  async function saveEmail(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch(`/api/sell/submissions/${v!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    if (r.ok) setEmailSaved(true);
  }
  async function send() {
    const text = msg.trim();
    if (!text || busy) return;
    setBusy(true);
    setMsg("");
    setV((cur) => cur && { ...cur, turns: [...cur.turns, { id: "tmp", role: "seller", message: text, createdAt: new Date().toISOString() }] });
    const r = await fetch(`/api/offers/${o!.id}/negotiate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setV((cur) => cur && { ...cur, turns: [...cur.turns.filter((t) => t.id !== "tmp"), { id: "err", role: "system", message: j.error, createdAt: "" }] });
    setV(j.view);
  }

  const amount = o ? (o.status === "accepted" ? o.acceptedAmount ?? o.amount : o.amount) : null;

  return (
    <div className="wrap">
      <div className="page-head" style={{ paddingBottom: 18 }}>
        {savedMode && saved && (
          <div className="notice warn" role="note" style={{ marginBottom: 12 }}>
            <b>Saved demo result, not a live run.</b> {saved.note} Captured {saved.capturedAt}. Buttons are turned off. <Link href="/sell" className="link-btn">Try the live review again</Link>
          </div>
        )}
        <span className="eyebrow">Your estimate</span>
        <div className="row" style={{ alignItems: "center" }}>
          <h1>{carName(v.car) || "Your car"}</h1>
          {v.grade && <span className={`grade grade-${v.grade}`} title="Condition grade from the photos">{v.grade}</span>}
        </div>
        <p>{[v.car.trim, miles(v.car.miles), v.car.color && cap(v.car.color)].filter(Boolean).join(" · ")}</p>
        <div className="row">
          {v.fixture && <span className="pill info">Sample car, not a seller upload</span>}
          {v.aiMode === "offline" && <span className="pill amber">AI review off: no photo analysis</span>}
          {sample && <span className="pill">Prices use sample listings (demo data)</span>}
          {v.history?.isSample && <span className="pill">Vehicle history is sample data</span>}
        </div>
      </div>

      <div className="answers">
        {/* 1. What is my estimated offer? */}
        <section className="card stack" aria-labelledby="q1">
          <span className="eyebrow">1 · Estimated offer</span>
          {o ? (
            <>
              <h2 id="q1" className="sr-only">Estimated offer</h2>
              <div className="row" style={{ alignItems: "baseline", gap: 10 }}>
                <div className="offer-amount num">{usd(amount)}</div>
                <Sample on={sample} />
              </div>
              {preliminary && o.status !== "accepted" && (
                <p className="small" style={{ color: "var(--amber)" }}>
                  Preliminary.{unseen.length ? ` Not photographed: ${unseen.map((z) => ZONE[z]).join(", ")}. If ${unseen.length > 1 ? "those areas have" : "that area has"} damage, up to ${usd(v.unseenAllowance)} may come off at inspection.` : ""}{unpriced.length ? ` ${unpriced.length} uncertain item${unpriced.length > 1 ? "s are" : " is"} checked in person, not priced.` : ""}
                </p>
              )}
              {o.amount !== o.initialAmount && o.status !== "accepted" && <p className="small muted">Up from our first offer of {usd(o.initialAmount)} after your counter.</p>}
              <p className="small muted">{o.status === "accepted" ? "Deal agreed. Next: pickup and a 15-minute inspection." : o.status === "declined" ? "You declined this offer. It stays on file until it expires." : o.status === "escalated" ? "A team member will follow up with you personally." : `Valid until ${expires}. Confirmed at an in-person inspection.`}</p>
              {open && !declining && (
                <div className="row">
                  <button className="btn btn-go" disabled={busy} onClick={() => act("accept")}>Accept {usd(o.amount)}</button>
                  <button className="btn btn-ghost" disabled={busy} onClick={() => { setShowNego(true); setTimeout(() => document.getElementById("nego-input")?.focus(), 50); }}>Counter</button>
                  <button className="btn btn-danger" disabled={busy} onClick={() => setDeclining(true)}>Decline</button>
                </div>
              )}
              {declining && (
                <div className="stack">
                  <label className="field">What would have made it work? (optional)<input id="decline-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. I was hoping for more" /></label>
                  <div className="row"><button className="btn btn-danger" disabled={busy} onClick={() => act("decline")}>Decline offer</button><button className="btn btn-ghost" onClick={() => setDeclining(false)}>Cancel</button></div>
                </div>
              )}
              {o.status === "accepted" && v.listingStatus === "review" && <div className="notice small">Our team reviews every car before it goes public. Once approved, buyers see these photos and findings on the listing. Your ZIP, email and offer history stay private.</div>}
              {o.status === "accepted" && v.inventoryId && v.listingStatus && v.listingStatus !== "review" && <div className="notice small">Listed. <Link href={`/cars/${v.inventoryId}`} className="link-btn">See what buyers see →</Link></div>}
              {open && <button className="link-btn small" style={{ justifySelf: "start" }} onClick={() => act("human")}>Talk to a person instead</button>}
              {savedMode && <p className="small muted">Saved copy: accept, counter and decline are off.</p>}
            </>
          ) : (
            <>
              <h2 id="q1">A person sets this price</h2>
              <p className="small muted">The photo report below is ready. We don&apos;t want to guess the price, so a team member follows up within one business day.</p>
              <ul className="small muted">{v.reviewReasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </>
          )}
        </section>

        {/* 2. What changed it? */}
        <section className="card stack" aria-labelledby="q2">
          <span className="eyebrow">2 · What changed it</span>
          <h2 id="q2" className="sr-only">What changed it</h2>
          {b ? (
            <div>
              <div className="adj"><span className="noimg">Market</span><span className="small">Typical asking price of {b.compsCount} similar listings <Sample on={sample} /></span><b className="num">{usd(b.marketMedian)}</b></div>
              <div className="adj"><span className="noimg">−{Math.round((1 - b.expectedSale / b.marketMedian) * 100)}%</span><span className="small">What it would likely sell for (listings sell below asking)</span><b className="num">{usd(b.expectedSale)}</b></div>
              {priced.map((f) => {
                const p = photoById.get(f.photoId);
                const mid = Math.round(((f.reconLow ?? 0) + (f.reconHigh ?? 0)) / 2);
                return (
                  <div className="adj" key={f.id}>
                    {p ? (
                      <button className="thumb" onClick={() => openFinding(f.id)} aria-label={`Open the photo showing the ${human(f.damageType)} on the ${human(f.panel)}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt="" />
                      </button>
                    ) : <span className="noimg">—</span>}
                    <span className="small"><b>{cap(human(f.damageType))}, {human(f.panel)}</b><br /><span className="muted">Repair estimate {usd(f.reconLow)}–{usd(f.reconHigh)} · <button className="link-btn small" onClick={() => { setSel(f.id); document.getElementById("evidence")?.scrollIntoView({ behavior: "smooth" }); }}>see finding</button></span></span>
                    <b className="num" style={{ color: "var(--stop)" }}>−{usd(mid)}</b>
                  </div>
                );
              })}
              <div className="adj"><span className="noimg">Prep</span><span className="small">Standard reconditioning{priced.length ? " and a repair buffer" : ""}</span><b className="num">−{usd(b.reconTotal - b.recon.reduce((a, r) => a + r.amount, 0))}</b></div>
              <div className="adj"><span className="noimg">Costs</span><span className="small">Holding, fees and dealer margin</span><b className="num">−{usd(b.resaleCostsAndSpread)}</b></div>
              {b.rounding !== 0 && <div className="adj"><span className="noimg">Round</span><span className="small">Rounded down to $50</span><b className="num">−{usd(Math.abs(b.rounding))}</b></div>}
              <div className="adj"><span className="noimg">=</span><b>Estimated offer</b><b className="num">{usd(b.offer)}</b></div>
            </div>
          ) : <p className="small muted">No automatic price for this car. A team member uses the photo report below.</p>}
        </section>

        {/* 3. What still needs checking? */}
        <section className="card stack" aria-labelledby="q3">
          <span className="eyebrow">3 · Still needs checking</span>
          <h2 id="q3" className="sr-only">What still needs checking</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
            {unseen.map((z) => <li key={z}><b>{cap(ZONE[z])}: not photographed.</b> We can&apos;t say it&apos;s clear.</li>)}
            {unpriced.map((f) => <li key={f.id}><button className="link-btn small" onClick={() => openFinding(f.id)}>{cap(human(f.damageType))}, {human(f.panel)}</button>: {f.uncertainty ?? "uncertain"}. Repair would be {usd(f.reconLow)}–{usd(f.reconHigh)} if confirmed.</li>)}
            {(v.coverage?.unusablePhotos ?? []).length > 0 && <li>{v.coverage!.unusablePhotos.length} photo{v.coverage!.unusablePhotos.length > 1 ? " was" : "s were"} too hard to read.</li>}
            <li>Mechanical condition, tires, smells and warning lights: photos can&apos;t show these.</li>
            <li>Title and open recalls on your exact VIN{v.recalls.length ? ` (${v.recalls.length} model-year recall${v.recalls.length > 1 ? "s" : ""} exist for this model)` : ""}.</li>
            {v.idCheck?.mismatches.map((m) => <li key={m}>{m}</li>)}
          </ul>
          <p className="small muted">The photo review covers visible cosmetic condition only. Every number is confirmed at a 15-minute inspection.</p>
        </section>
      </div>

      {/* Evidence */}
      <section className="card stack" style={{ marginTop: 24 }} id="evidence">
        <div className="row">
          <div><span className="eyebrow">Photo evidence</span><h2 style={{ fontSize: 24, marginTop: 8 }}>{priced.length ? `${priced.length} priced finding${priced.length > 1 ? "s" : ""}` : "No priced damage"}{unpriced.length ? ` · ${unpriced.length} to inspect` : ""}</h2></div>
          <span className="spacer" />
          {v.grade && <span className="pill">Grade {v.grade}: {v.gradeExplanation}</span>}
        </div>
        <PhotoPins photos={v.photos} findings={v.findings} selected={sel ?? v.findings[0]?.id ?? null} onSelect={setSel} flagged={v.flags} onFlag={savedMode ? undefined : flag} onOpen={openPhoto} />
        <p className="small muted">Findings come from the AI photo review ({v.aiMode === "live" ? "Google Gemini" : "off"}); repair estimates come from our fixed cost table, never from the AI.</p>
      </section>

      {/* Negotiation */}
      {o && (showNego || v.turns.length > 0) && (
        <section className="card stack" style={{ marginTop: 24 }}>
          <div className="row">
            <div><span className="eyebrow">Counter offer</span><h2 style={{ fontSize: 24, marginTop: 8 }}>Talk to our buying agent</h2></div>
            <span className="spacer" />
            <span className="small muted">AI agent. Prices come from our pricing rules, not the AI.{sample ? " Market figures are sample data." : ""}</span>
          </div>
          <div className="chat-log-n" ref={chatRef} aria-live="polite">
            {v.turns.length === 0 && <div className="bubble agent">Hi! Tell me what price you had in mind and why. I&apos;ll show you what our number is based on.</div>}
            {v.turns.map((t) => <div key={t.id + t.createdAt} className={`bubble ${t.role === "seller" ? "me" : t.role}`}>{t.message}</div>)}
            {busy && <div className="bubble agent"><span className="spinner" style={{ display: "inline-block", verticalAlign: "middle" }} /> Thinking…</div>}
          </div>
          {open && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <input id="nego-input" className="input" style={{ flex: 1, minWidth: 200 }} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. I was hoping for $17,000" maxLength={600} />
              <button className="btn btn-primary" disabled={busy || !msg.trim()}>Send</button>
            </form>
          )}
        </section>
      )}

      {/* Method */}
      <section className="card stack" style={{ marginTop: 24 }}>
        <details className="more">
          <summary>How the estimate is calculated</summary>
          <div className="stack" style={{ marginTop: 14 }}>
            {v.explanation && <p style={{ color: "var(--bone-2)" }}>{v.explanation.summary}</p>}
            <dl className="specs">{v.assumptions.map((a) => <div key={a.label}><dt>{a.label}</dt><dd className="small">{a.value}</dd></div>)}</dl>
            {v.compsMeta && (
              <p className="small muted">
                Comparable listings: {v.compsMeta.source}. {v.compsMeta.priceType === "asking" ? "Asking prices, not completed sales." : "Completed sales."} Within {v.compsMeta.radiusMi} miles, seen {v.compsMeta.retrievedAt}. {v.compsMeta.exact} exact match{v.compsMeta.exact === 1 ? "" : "es"} (same year, make, model){v.compsMeta.broadened ? `, ${v.compsMeta.broadened} broadened` : ""}. Removed: {v.compsMeta.droppedDuplicates} duplicate, {v.compsMeta.droppedStale} stale (over 120 days listed). Each price is adjusted for the mileage difference. The asking price is what a retail buyer sees; a dealer pays less because of the costs listed above.
              </p>
            )}
            {v.comps.length > 0 && (
              <div className="scroll-x" style={{ border: 0 }}>
                <table className="table">
                  <thead><tr><th>Source</th><th>Car</th><th>Match</th><th className="r">Miles</th><th className="r">Distance</th><th className="r">Asking</th><th className="r">Adjusted to yours</th></tr></thead>
                  <tbody>{v.comps.map((c, i) => <tr key={i}><td>{c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.source}</a> : c.source}</td><td>{[c.year, c.make, c.model, c.trim].filter(Boolean).join(" ")}</td><td>{c.match}</td><td className="r">{c.miles.toLocaleString()}</td><td className="r">{c.distanceMi != null ? `${c.distanceMi} mi` : "—"}</td><td className="r">{usd(c.listPrice)}</td><td className="r">{usd(c.adjustedPrice)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
        </details>
        <details className="more">
          <summary>Vehicle identity and recalls</summary>
          <div className="stack" style={{ marginTop: 14 }}>
            <dl className="specs">
              <div><dt>VIN (NHTSA)</dt><dd className="mono small">{v.vin?.ok ? v.vin.vin : "Not provided"}</dd></div>
              <div><dt>Decoded</dt><dd>{v.vin?.ok ? `${v.vin.modelYear} ${v.vin.make} ${v.vin.model}` : "—"}</dd></div>
              <div><dt>AI from photos</dt><dd>{v.visionId ? `${v.visionId.year_min === v.visionId.year_max ? v.visionId.year_min : `${v.visionId.year_min}–${v.visionId.year_max}`} ${v.visionId.make} ${v.visionId.model}` : "—"}</dd></div>
              <div><dt>Photos vs. VIN</dt><dd>{v.idCheck?.matchesVin == null ? "—" : v.idCheck.matchesVin ? <span className="ok">Match ✓</span> : <span className="bad">Mismatch</span>}</dd></div>
            </dl>
            {v.idCheck?.notes.map((m) => <div key={m} className="notice small">{m}</div>)}
            <b className="small">Model-year recalls (NHTSA)</b>
            {v.recalls.length === 0 ? <p className="small muted">None listed for this make, model and year.</p> : v.recalls.slice(0, 5).map((r) => <div key={r.campaign} className="panel small"><b>{cap(r.component.toLowerCase())}</b> <span className="muted">· campaign {r.campaign}</span></div>)}
            <p className="small muted">These are recalls for the model year, not open recalls on your exact car. Check your VIN at <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">nhtsa.gov/recalls</a>.</p>
          </div>
        </details>
      </section>

      {o && ["accepted", "declined"].includes(o.status) && <Feedback flow="sell" />}

      {!savedMode && <section className="row small" style={{ marginTop: 20, gap: 16, alignItems: "center" }}>
        {!v.hasEmail && !emailSaved ? (
          <form className="row" onSubmit={saveEmail} style={{ gap: 8 }}>
            <label htmlFor="report-email" className="muted">Want this report by email? (optional)</label>
            <input id="report-email" className="input" type="email" style={{ width: 220 }} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <button className="btn btn-ghost btn-sm" disabled={!email.includes("@")}>Save</button>
          </form>
        ) : <span className="muted">Email saved. (Demo: no email is actually sent.)</span>}
        <span className="spacer" />
        {!v.inventoryId && !v.fixture && (
          !confirmDelete
            ? <button className="link-btn small" onClick={() => setConfirmDelete(true)}>Delete my photos and data</button>
            : <><span>This permanently removes your photos, report, offer and messages from our site. It can&apos;t be undone.</span><button className="btn btn-danger btn-sm" disabled={busy} onClick={deleteMine}>Delete everything</button><button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>Cancel</button></>
        )}
      </section>}
      <p className="small muted" style={{ marginTop: 16 }}>An estimate, not an appraisal. Photos can&apos;t show mechanical condition; the price is confirmed at an in-person inspection.</p>

      {lb && <Lightbox items={lb.items} start={lb.start} title={carName(v.car) || "Photos"} onClose={() => setLb(null)} />}
    </div>
  );
}
