import type { Metadata } from "next";
import Link from "next/link";
import { KB } from "@/lib/kb/docs";

export const metadata: Metadata = { title: "How it works" };

export default function HowItWorks() {
  const docs = KB.filter((d) => !d.official);
  const official = KB.filter((d) => d.official);
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">How it works</span>
        <h1>Plain rules, written down.</h1>
        <p>This is the same information our help assistant answers from. It cites these sections in every answer.</p>
        <div className="row"><Link className="btn btn-primary" href="/sell">Get an offer</Link><Link className="btn btn-ghost" href="/inventory">Browse cars</Link></div>
      </div>
      <div className="stack" style={{ gap: 18 }}>
        {[...docs, ...official].map((d) => (
          <section key={d.id} id={d.id === "selling" ? "sell" : d.id === "buying" ? "buy" : d.id === "payments" ? "demo" : d.id} className="card stack">
            <div className="row"><h2 style={{ fontSize: 26 }}>{d.title}</h2>{d.official && d.url && <a className="pill info" href={d.url} target="_blank" rel="noreferrer">Official source ↗</a>}</div>
            <div className="split" style={{ gap: 14 }}>
              {d.sections.map((s) => (
                <div key={s.heading} className="panel">
                  <b>{s.heading}</b>
                  <p className="small" style={{ color: "var(--bone-2)", marginTop: 6 }}>{s.text}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
