import type { Metadata } from "next";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import { list } from "@/lib/store";
import { DEFAULT_POLICY } from "@/lib/pricing";
import { usd, carName } from "@/lib/format";
import type { ChatLog, Feedback, InventoryCar, NegotiationTurn, Offer, Order, Submission } from "@/lib/types";
import { AdminLogin, ArtButtons, OverrideForm, ReviewButtons } from "@/components/AdminTools";

export const metadata: Metadata = { title: "Team dashboard", robots: { index: false } };
export const dynamic = "force-dynamic";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export default async function Admin() {
  if (!(await isAdmin())) return <div className="wrap"><div className="page-head"><span className="eyebrow">Team only</span><h1>Team dashboard</h1><p>Enter the team passcode to see submissions, offers, margins and negotiation transcripts.</p></div><AdminLogin /></div>;

  const [subs, offers, turns, chats, fb, orders, review] = await Promise.all([
    list<Submission>("submissions"), list<Offer>("offers"), list<NegotiationTurn>("turns"), list<ChatLog>("chat"), list<Feedback>("feedback"), list<Order>("orders"),
    list<InventoryCar>("inventory", (c) => c.status === "review"),
  ]);
  const withArt = (await list<InventoryCar>("inventory", (c) => !!c.art && c.status !== "sold")).sort((a, b) => (b.art!.updatedAt ?? "").localeCompare(a.art!.updatedAt ?? ""));
  const flagged = subs.filter((x) => (x.flags ?? []).length > 0);
  subs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byId = new Map(offers.map((o) => [o.id, o]));
  const decided = offers.filter((o) => ["accepted", "declined"].includes(o.status));
  const accepted = offers.filter((o) => o.status === "accepted");
  const margin = (s: Submission, price: number) => s.valuation ? s.valuation.expectedSale - s.valuation.reconTotal - s.valuation.holding - s.valuation.fees - price : 0;
  const margins = accepted.map((o) => { const s = subs.find((x) => x.id === o.submissionId)!; return margin(s, o.acceptedAmount ?? o.amount); });
  const agentTurns = turns.filter((t) => t.role === "agent");
  const ceilingBreaches = agentTurns.filter((t) => { const o = byId.get(t.offerId); return o && (t.decidedPrice ?? 0) > o.ceiling; }).length;
  const kpis = [
    { k: "Submissions", v: String(subs.length) },
    { k: "Offers made", v: String(offers.length) },
    { k: "Acceptance rate", v: decided.length ? `${Math.round((accepted.length / decided.length) * 100)}%` : "—" },
    { k: "Avg margin (accepted)", v: margins.length ? usd(avg(margins)) : "—" },
    { k: "Avg negotiation rounds", v: offers.length ? avg(offers.map((o) => o.round)).toFixed(1) : "—" },
    { k: "Escalations", v: String(offers.filter((o) => o.status === "escalated").length) },
    { k: "Ceiling breaches", v: String(ceilingBreaches) },
    { k: "Validator rejections", v: String(agentTurns.filter((t) => t.validatorOk === false).length) },
    { k: "Help questions", v: String(chats.length) },
    { k: "“Not in our info” answers", v: chats.length ? `${Math.round((chats.filter((c) => c.refused).length / chats.length) * 100)}%` : "—" },
    { k: "Reservations", v: String(orders.length) },
    { k: "Feedback (fairness avg)", v: fb.length ? `${avg(fb.map((f) => f.fairness)).toFixed(1)} / 5 (n=${fb.length})` : "—" },
  ];

  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Team dashboard</span>
        <h1>Deals, margins and transcripts</h1>
        <div className="row"><span className="pill">Pricing policy v{DEFAULT_POLICY.version}</span><span className="pill">Target margin {DEFAULT_POLICY.targetMarginPct * 100}% · minimum {DEFAULT_POLICY.minMarginPct * 100}%</span><span className="pill">Max {DEFAULT_POLICY.maxRounds} rounds · step ≤ {usd(DEFAULT_POLICY.maxStepUsd)}</span></div>
      </div>
      <div className="car-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
        {kpis.map((k) => <div key={k.k} className="card card-tight"><div className="small muted">{k.k}</div><div style={{ font: "700 26px/1.2 var(--display)", marginTop: 6 }}>{k.v}</div></div>)}
      </div>

      <section className="card stack" style={{ marginTop: 24 }}>
        <span className="eyebrow">Waiting for review before listing ({review.length})</span>
        {review.length === 0 && <p className="small muted">Nothing waiting. Cars we buy from sellers show up here first and stay private until approved.</p>}
        {review.map((c) => (
          <div key={c.id} className="row panel" style={{ alignItems: "center" }}>
            <Link href={`/cars/${c.id}`}><b>{carName(c)}</b></Link>
            <span className="small muted">{c.photos.length} photos · list {usd(c.price)} · bought {usd(c.cost)}</span>
            <span className="spacer" />
            <ReviewButtons carId={c.id} />
          </div>
        ))}
      </section>

      <section className="card stack" style={{ marginTop: 24 }}>
        <span className="eyebrow">Listing art: AI model previews ({withArt.length})</span>
        <p className="small muted">One studio illustration is queued when a car is approved. Buyers see it only after you approve it, always labeled “AI-generated illustration” and kept apart from real photos. Reject anything with the wrong generation, body style, trim or color.</p>
        {withArt.length === 0 && <p className="small muted">None yet.</p>}
        {withArt.map((c) => (
          <div key={c.id} className="row panel" style={{ alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.art!.url ? <a href={c.art!.url} target="_blank" rel="noreferrer"><img src={c.art!.url} alt={`AI illustration for ${carName(c)}`} style={{ width: 120, borderRadius: 8 }} /></a> : <span className="noimg" style={{ width: 120 }}>no image</span>}
            <span className="small"><b>{carName(c)}</b> · {c.art!.status}{c.art!.status === "ready" ? ` · review: ${c.art!.review}` : ""} · {c.art!.model}{c.art!.sourceRefs.length ? ` · reference: ${c.art!.sourceRefs.length} approved photo` : " · text prompt only"}{c.art!.error ? <><br /><span style={{ color: "var(--amber)" }}>{c.art!.error}</span></> : null}</span>
            <span className="spacer" />
            <ArtButtons carId={c.id} ready={c.art!.status === "ready"} />
          </div>
        ))}
      </section>

      {flagged.length > 0 && (
        <section className="card stack" style={{ marginTop: 24 }}>
          <span className="eyebrow">Findings sellers disagreed with ({flagged.length})</span>
          {flagged.map((x) => (
            <div key={x.id} className="small panel"><Link href={`/sell/${x.id}`}>{carName({ year: x.statedYear, make: x.statedMake, model: x.statedModel })}</Link>: {(x.flags ?? []).map((fl) => { const f = x.findings.find((y) => y.id === fl.findingId); return f ? `${f.damageType} on ${f.panel}` : fl.findingId; }).join(", ")}</div>
          ))}
        </section>
      )}

      <section className="card stack" style={{ marginTop: 24 }}>
        <span className="eyebrow">Submissions</span>
        <div className="scroll-x" style={{ border: 0 }}>
          <table className="table">
            <thead><tr><th>When</th><th>Car</th><th>Grade</th><th>Status</th><th className="r">Market</th><th className="r">First offer</th><th className="r">Now / agreed</th><th className="r">Ceiling</th><th className="r">Margin at price</th><th>AI</th></tr></thead>
            <tbody>
              {subs.map((s) => { const o = s.offerId ? byId.get(s.offerId) : null; const price = o ? o.acceptedAmount ?? o.amount : null; return (
                <tr key={s.id}>
                  <td className="small">{new Date(s.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  <td><Link href={`/sell/${s.id}`}>{carName({ year: s.statedYear, make: s.statedMake, model: s.statedModel })}</Link>{s.isDemo && <span className="pill" style={{ marginLeft: 6 }}>demo</span>}</td>
                  <td>{s.grade ?? "—"}</td>
                  <td>{o ? o.status : s.status}</td>
                  <td className="r">{usd(s.valuation?.marketMedian)}</td>
                  <td className="r">{usd(o?.initialAmount)}</td>
                  <td className="r">{usd(price)}</td>
                  <td className="r">{usd(o?.ceiling)}</td>
                  <td className="r">{price != null ? usd(margin(s, price)) : "—"}</td>
                  <td className="small">{s.aiMode}</td>
                </tr>); })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="split" style={{ marginTop: 24, alignItems: "start" }}>
        <div className="card stack">
          <span className="eyebrow">Negotiation transcripts</span>
          {offers.filter((o) => o.round > 0 || o.status === "escalated").map((o) => {
            const s = subs.find((x) => x.id === o.submissionId);
            const t = turns.filter((x) => x.offerId === o.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            return (
              <details key={o.id} className="panel">
                <summary style={{ cursor: "pointer" }}><b>{s ? carName({ year: s.statedYear, make: s.statedMake, model: s.statedModel }) : o.id}</b> · {o.status} · {o.round} rounds</summary>
                <div className="stack" style={{ gap: 6, marginTop: 10 }}>
                  {t.map((x) => <div key={x.id} className="small"><b>{x.role}</b>{x.decidedAction ? ` [${x.decidedAction} ${x.decidedPrice ? usd(x.decidedPrice) : ""}${x.validatorOk === false ? ", template used" : ""}]` : ""}: {x.message}</div>)}
                </div>
              </details>
            );
          })}
          <OverrideForm offers={offers.filter((o) => ["pending", "countered", "escalated"].includes(o.status)).map((o) => ({ id: o.id, label: `${subs.find((s) => s.id === o.submissionId)?.statedModel ?? o.id} · ${usd(o.amount)} · ${o.status}` }))} />
        </div>
        <div className="card stack">
          <span className="eyebrow">Help assistant log</span>
          {chats.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25).map((c) => (
            <details key={c.id} className="panel small">
              <summary style={{ cursor: "pointer" }}>{c.refused ? "∅ " : ""}{c.question}</summary>
              <p style={{ marginTop: 6 }}>{c.answer}</p>
              <p className="muted" style={{ marginTop: 4 }}>{(c.toolCalls as string[] | null)?.length ? `tools: ${(c.toolCalls as string[]).join(", ")} · ` : ""}{c.latencyMs} ms</p>
            </details>
          ))}
          <span className="eyebrow" style={{ marginTop: 10 }}>Pilot feedback</span>
          {fb.map((f) => <div key={f.id} className="small panel">{f.flow}: ease {f.ease}, trust {f.trust}, fairness {f.fairness}, again {f.wouldUse}{f.comment ? ` — “${f.comment}”` : ""}</div>)}
        </div>
      </section>
    </div>
  );
}
