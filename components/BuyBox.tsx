"use client";
import { useState } from "react";
import type { InventoryCar } from "@/lib/types";
import { usd } from "@/lib/format";
import { monthlyPayment } from "@/lib/pricing";
import { Feedback } from "./Feedback";

/** Simulated reserve: no card, no charge, no email sent. */
export function BuyBox({ car }: { car: Omit<InventoryCar, "cost"> }) {
  const [status, setStatus] = useState(car.status);
  const [reserving, setReserving] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function reserve() {
    setErr(null);
    const r = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inventoryId: car.id, name, email }) });
    const j = await r.json();
    if (!r.ok) return setErr(j.error);
    setStatus("pending");
    setDone(true);
    setReserving(false);
  }

  return (
    <div className="stack">
      {done ? (
        <div className="notice">Simulated reservation saved. In a real store this would hold the car for 48 hours. No email or payment was sent.</div>
      ) : status !== "available" ? (
        <div className="notice warn">This car is reserved.</div>
      ) : reserving ? (
        <div className="stack">
          <label className="field">Full name<input id="res-name" className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field">Email<input id="res-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <div className="notice small">Simulation only: no card is collected and nothing is charged.</div>
          {err && <div className="notice err">{err}</div>}
          <div className="row"><button className="btn btn-primary" onClick={reserve} disabled={name.trim().length < 2 || !email.includes("@")}>Reserve (simulated)</button><button className="btn btn-ghost" onClick={() => setReserving(false)}>Cancel</button></div>
        </div>
      ) : (
        <button className="btn btn-primary" style={{ justifySelf: "start" }} onClick={() => setReserving(true)}>Reserve (simulated)</button>
      )}
      {done && <Feedback flow="buy" />}
    </div>
  );
}

export function PaymentCalc({ price }: { price: number }) {
  const [down, setDown] = useState(Math.round(price * 0.1 / 500) * 500);
  const [apr, setApr] = useState(7.9);
  const [term, setTerm] = useState(60);
  const pay = monthlyPayment(Math.max(0, price - down), apr, term);
  return (
    <div className="stack">
      <div className="grid-form">
        <label className="field">Down payment<input id="pay-down" className="input" inputMode="numeric" value={down} onChange={(e) => setDown(Number(e.target.value.replace(/\D/g, "")) || 0)} /></label>
        <label className="field">APR %<input id="pay-apr" className="input" inputMode="decimal" value={apr} onChange={(e) => setApr(Number(e.target.value) || 0)} /></label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>Term<select id="pay-term" className="input" value={term} onChange={(e) => setTerm(Number(e.target.value))}>{[36, 48, 60, 72].map((t) => <option key={t} value={t}>{t} months</option>)}</select></label>
      </div>
      <p><span className="offer-amount num" style={{ fontSize: 32 }}>{usd(pay)}</span><span className="muted"> /month</span></p>
      <p className="small muted">Estimate only; your rate depends on your lender and credit. Excludes tax, title and fees.</p>
    </div>
  );
}
