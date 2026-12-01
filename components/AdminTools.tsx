"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminLogin() {
  const [p, setP] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  return (
    <form className="card row" style={{ maxWidth: 520 }} onSubmit={async (e) => {
      e.preventDefault();
      const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: p }) });
      if (r.ok) router.refresh(); else setErr((await r.json().catch(() => null))?.error ?? "Wrong passcode.");
    }}>
      <input id="admin-pass" className="input" type="password" value={p} onChange={(e) => setP(e.target.value)} placeholder="Team passcode" style={{ flex: 1 }} />
      <button className="btn btn-primary">Open</button>
      {err && <span className="bad small">{err}</span>}
    </form>
  );
}

export function OverrideForm({ offers }: { offers: { id: string; label: string }[] }) {
  const [id, setId] = useState(offers[0]?.id ?? "");
  const [amt, setAmt] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  if (!offers.length) return null;
  return (
    <form className="stack" style={{ marginTop: 8 }} onSubmit={async (e) => {
      e.preventDefault();
      const r = await fetch("/api/admin/override", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offerId: id, amount: Number(amt) }) });
      const j = await r.json();
      setMsg(r.ok ? "Offer updated." : j.error);
      if (r.ok) router.refresh();
    }}>
      <span className="eyebrow">Manual price override</span>
      <div className="row">
        <select id="ov-offer" className="input" style={{ flex: 1 }} value={id} onChange={(e) => setId(e.target.value)}>{offers.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
        <input id="ov-amount" className="input" style={{ width: 140 }} inputMode="numeric" placeholder="New offer $" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ""))} />
        <button className="btn btn-ghost btn-sm">Update</button>
      </div>
      {msg && <span className="small muted">{msg}</span>}
    </form>
  );
}

export function ReviewButtons({ carId }: { carId: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  async function go(reject: boolean) {
    setBusy(true);
    const r = await fetch("/api/admin/approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ carId, reject }) });
    const j = await r.json();
    setBusy(false);
    setMsg(r.ok ? (reject ? "Removed." : "Listed.") : j.error);
    if (r.ok) router.refresh();
  }
  return (
    <span className="row" style={{ gap: 6 }}>
      <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go(false)}>Approve &amp; list</button>
      <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go(true)}>Remove</button>
      {msg && <span className="small muted">{msg}</span>}
    </span>
  );
}

export function ArtButtons({ carId, ready }: { carId: string; ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  async function go(action: "approve" | "reject" | "regenerate") {
    setBusy(true);
    const r = await fetch("/api/admin/art", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ carId, action }) });
    const j = await r.json();
    setBusy(false);
    setMsg(r.ok ? (action === "regenerate" ? "Queued. Refresh in a minute." : action === "approve" ? "Approved." : "Rejected.") : j.error);
    if (r.ok) router.refresh();
  }
  return (
    <span className="row" style={{ gap: 6 }}>
      {ready && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go("approve")}>Approve art</button>}
      {ready && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go("reject")}>Reject (wrong generation, body, trim or color)</button>}
      <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go("regenerate")}>Regenerate</button>
      {msg && <span className="small muted">{msg}</span>}
    </span>
  );
}
