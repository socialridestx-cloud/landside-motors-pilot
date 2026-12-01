"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type Src = { n: number; title: string; heading: string; url: string | null; official: boolean };
type Msg = { role: "user" | "assistant"; text: string; parts?: { text: string; cites: number[] }[]; sources?: Src[]; mode?: string };

const QUICK = ["How is my offer calculated?", "How do I transfer a title in Texas?", "Any SUVs under $30k?", "What does 'verify in person' mean?"];
const KEY = "lm-chat-v1";

export function ChatWidget() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [sid] = useState(() => Math.random().toString(36).slice(2, 12));
  const body = useRef<HTMLDivElement>(null);
  const carId = path.startsWith("/cars/") ? path.split("/")[2] : null;

  useEffect(() => {
    try {
      const s = sessionStorage.getItem(KEY);
      if (s) setMsgs(JSON.parse(s));
    } catch {}
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch {}
    body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [msgs, open]);
  useEffect(() => {
    const h = (e: Event) => { setOpen(true); const q = (e as CustomEvent<string>).detail; if (q) void ask(q); };
    window.addEventListener("lm-ask", h);
    return () => window.removeEventListener("lm-ask", h);
  });

  async function ask(q: string) {
    q = q.trim();
    if (!q || busy) return;
    const history = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setInput("");
    setBusy(true);
    try {
      const r = await fetch("/api/help", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, history, page: path, carId, sessionId: sid }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMsgs((m) => [...m, { role: "assistant", text: j.text, parts: j.parts, sources: j.sources, mode: j.mode }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: e instanceof Error && e.message ? e.message : "Sorry, something went wrong. Please try again." }]);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button className="chat-fab" onClick={() => setOpen(true)} aria-label="Open the Landside help assistant">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
        Ask anything
      </button>
    );

  return (
    <div className="chat-panel" role="dialog" aria-label="Landside help assistant">
      <div className="chat-head">
        <span className="brand-mark" aria-hidden>L</span>
        <div style={{ flex: 1 }}>
          <b>Landside assistant</b>
          <span>Answers from our policies and live inventory, with sources</span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close chat">✕</button>
      </div>
      <div className="chat-body" ref={body} aria-live="polite">
        {msgs.length === 0 && <div className="chat-msg bot">Hi! Ask me how offers work, what&apos;s in stock, or how to transfer a title in Texas. I&apos;ll show where each answer comes from.</div>}
        {msgs.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role === "user" ? "me" : "bot"}`}>
            {m.parts?.length ? m.parts.map((p, k) => {
              const t = p.text.trim();
              const item = /^([-•*]|\d+[.)])\s+/.test(t);
              const body = <>{item ? `• ${t.replace(/^([-•*]|\d+[.)])\s+/, "")}` : `${t} `}{p.cites.map((c) => <sup key={c}>[{c}]</sup>)}</>;
              return item ? <div key={k} style={{ marginTop: 4 }}>{body}</div> : <span key={k}>{body}</span>;
            }) : m.text}
            {!!m.sources?.length && (
              <div className="chat-src">
                {m.sources.map((s) => (
                  <div key={s.n}>[{s.n}] {s.url ? <a href={s.url} target={s.url.startsWith("http") ? "_blank" : undefined} rel="noreferrer">{s.title}: {s.heading}</a> : `${s.title}: ${s.heading}`}{s.official ? " · official" : ""}</div>
                ))}
              </div>
            )}
            {m.mode === "offline" && <div className="chat-src">Offline mode: showing the closest policy text (AI key not configured).</div>}
          </div>
        ))}
        {busy && <div className="chat-msg bot"><span className="spinner" style={{ display: "inline-block", verticalAlign: "middle" }} /> Looking that up…</div>}
      </div>
      {msgs.length === 0 && (
        <div className="chat-quick">{QUICK.map((q) => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div>
      )}
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
        <input id="chat-input" className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about offers, cars, titles…" aria-label="Your question" maxLength={500} />
        <button className="btn btn-primary btn-sm" disabled={busy || !input.trim()}>Send</button>
      </form>
    </div>
  );
}

export function askAssistant(q: string) {
  window.dispatchEvent(new CustomEvent("lm-ask", { detail: q }));
}
