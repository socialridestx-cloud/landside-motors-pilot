"use client";
import { useEffect, useRef, useState } from "react";

/** Drag-to-rotate viewer built from the perimeter photos (front → corners → sides → rear). */
export function Spin({ frames, alt, isModel, credit }: { frames: string[]; alt: string; isModel: boolean; credit: { by: string; url: string | null; license: string | null } | null }) {
  const [i, setI] = useState(0);
  const drag = useRef<{ x: number; i: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = frames.length;

  useEffect(() => {
    frames.forEach((f) => { const im = new Image(); im.src = f; });
  }, [frames]);

  if (!n) return <div className="spin" />;
  const stepPx = () => Math.max(30, (box.current?.clientWidth ?? 600) / (n * 1.2));
  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, i }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const d = Math.round((drag.current.x - e.clientX) / stepPx());
    setI((((drag.current.i + d) % n) + n) % n);
  };
  const onUp = () => { drag.current = null; };

  return (
    <div>
      <div className="spin" ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} role="img" aria-label={`${alt}: drag to rotate`} tabIndex={0}
        onKeyDown={(e) => { if (e.key === "ArrowRight") setI((i + 1) % n); if (e.key === "ArrowLeft") setI((i - 1 + n) % n); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={frames[i]} alt={`${alt}, view ${i + 1} of ${n}${isModel ? " (model photo)" : ""}`} draggable={false} />
        <div className="hud">
          <span className="pill" style={{ background: "rgb(8 9 11 / 0.65)" }}>{n > 1 ? "⟲ Drag to rotate · ← → keys" : isModel ? "Model photo" : "Photo"}</span>
          {n > 1 && <span className="dial" aria-hidden>{frames.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</span>}
        </div>
      </div>
      {isModel && credit && (
        <p className="small muted" style={{ marginTop: 8 }}>
          Representative model photo, not this exact car. {credit.url ? <a href={credit.url} target="_blank" rel="noreferrer">Photo by {credit.by}</a> : `Photo by ${credit.by}`}{credit.license ? `, ${credit.license}` : ""}.
        </p>
      )}
    </div>
  );
}
