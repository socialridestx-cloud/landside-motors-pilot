"use client";
import { useEffect, useRef, useState } from "react";

export type LbItem = { url: string; caption: string; badge?: string; box?: { x: number; y: number; w: number; h: number } | null };

/**
 * Full-size photo viewer. Arrow keys / swipe to move, Escape to close, click or Z to zoom
 * (drag to pan while zoomed). Focus moves into the dialog and returns to the opener on close.
 */
export function Lightbox({ items, start, onClose, title }: { items: LbItem[]; start: number; onClose: () => void; title: string }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(false);
  const [pan, setPan] = useState({ x: 50, y: 50 });
  const opener = useRef<Element | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const n = items.length;
  const go = (d: number) => { setZoom(false); setI((k) => (k + d + n) % n); };

  useEffect(() => {
    opener.current = document.activeElement;
    closeBtn.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; (opener.current as HTMLElement | null)?.focus?.(); };
  }, []);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    else if (e.key.toLowerCase() === "z") setZoom((z) => !z);
    else if (e.key === "Tab") {
      // keep focus inside the dialog
      const f = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
      const idx = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && idx <= 0) { e.preventDefault(); f[f.length - 1]?.focus(); }
      else if (!e.shiftKey && idx === f.length - 1) { e.preventDefault(); f[0]?.focus(); }
    }
  }
  const it = items[i];
  if (!it) return null;

  return (
    <div className="lb" role="dialog" aria-modal="true" aria-label={`${title}: photo ${i + 1} of ${n}`} onKeyDown={onKey}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lb-bar">
        <span className="small">{i + 1} / {n} · {it.caption}</span>
        {it.badge && <span className="pill amber">{it.badge}</span>}
        <span className="spacer" />
        <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => !z)} aria-pressed={zoom}>{zoom ? "Zoom out" : "Zoom in"}</button>
        <button ref={closeBtn} className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close photo viewer">Close ✕</button>
      </div>
      <div className="lb-stage"
        onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY, moved: false }; }}
        onPointerMove={(e) => {
          if (!swipe.current) return;
          if (Math.abs(e.clientX - swipe.current.x) > 6) swipe.current.moved = true;
          if (zoom) {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setPan({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
          }
        }}
        onPointerUp={(e) => {
          const s = swipe.current; swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (!zoom && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1);
          else if (!s.moved) setZoom((z) => !z);
        }}>
        <div className="lb-frame" style={zoom ? { transform: "scale(2.2)", transformOrigin: `${pan.x}% ${pan.y}%` } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={it.url} alt={it.caption} draggable={false} />
          {it.box && <span className="pin-box on" style={{ left: `${it.box.x * 100}%`, top: `${it.box.y * 100}%`, width: `${it.box.w * 100}%`, height: `${it.box.h * 100}%` }} aria-hidden />}
        </div>
        {n > 1 && <button className="lb-nav prev" onClick={(e) => { e.stopPropagation(); go(-1); }} onPointerUp={(e) => e.stopPropagation()} aria-label="Previous photo">‹</button>}
        {n > 1 && <button className="lb-nav next" onClick={(e) => { e.stopPropagation(); go(1); }} onPointerUp={(e) => e.stopPropagation()} aria-label="Next photo">›</button>}
      </div>
      <p className="small lb-help">← → or swipe to move · click or Z to zoom · Esc to close</p>
    </div>
  );
}
