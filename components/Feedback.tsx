"use client";
import { useState } from "react";

const QS = [
  { k: "ease", q: "How easy was this?" },
  { k: "trust", q: "How much did you trust the report?" },
  { k: "fairness", q: "How fair did the price feel?" },
  { k: "wouldUse", q: "Would you use this again?" },
] as const;

/** Pilot feedback form (1–5 scale + one open question). */
export function Feedback({ flow }: { flow: "sell" | "buy" }) {
  const [vals, setVals] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <div className="notice" style={{ marginTop: 24 }}>Thanks — your feedback helps us improve the pilot.</div>;
  return (
    <section className="card stack" style={{ marginTop: 24 }}>
      <span className="eyebrow">Pilot feedback · 30 seconds</span>
      <div className="grid-form">
        {QS.map(({ k, q }) => (
          <div key={k} className="stack" style={{ gap: 6 }}>
            <span className="small">{q}</span>
            <div className="row" style={{ gap: 6 }} role="radiogroup" aria-label={q}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={vals[k] === n} className={`btn btn-sm ${vals[k] === n ? "btn-primary" : "btn-ghost"}`} onClick={() => setVals({ ...vals, [k]: n })}>{n}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <label className="field">What almost made you quit?<textarea id="fb-comment" className="input" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
      <button className="btn btn-primary" style={{ justifySelf: "start" }} disabled={Object.keys(vals).length < 4} onClick={async () => { await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow, ...vals, comment }) }); setSent(true); }}>Send feedback</button>
    </section>
  );
}
