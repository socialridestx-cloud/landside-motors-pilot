"use client";
import { useEffect, useRef, useState } from "react";
import type { InventoryCar } from "@/lib/types";
import { INTERIOR_ANGLES } from "@/lib/types";
import { cap, human } from "@/lib/format";
import { Lightbox, type LbItem } from "./Lightbox";

type Car = Omit<InventoryCar, "cost">;
type Tab = "walk" | "exterior" | "interior" | "condition";
const angleLabel = (a: string) => cap(human(a.replace(/^damage_\d$/, "damage close-up")));

/** Buyer media: actual photos first (walkaround, exterior, interior, condition), AI art kept separate. */
export function CarGallery({ car }: { car: Car }) {
  const actual = car.photos.filter((p) => p.kind !== "representative" && !car.photoIsModel);
  const representative = car.photos.filter((p) => p.kind === "representative" || car.photoIsModel);
  const exterior = actual.filter((p) => !INTERIOR_ANGLES.includes(p.angle as never) && p.angle !== "vin_plate");
  const interior = actual.filter((p) => INTERIOR_ANGLES.includes(p.angle as never));
  const hasWalk = car.spin.length >= 4;
  const findingItems = car.findings.filter((f) => car.findingPhotos[f.photoId]);
  const art = car.art && car.art.status === "ready" && car.art.review === "approved" && car.art.url ? car.art : null;
  const [tab, setTab] = useState<Tab>(hasWalk ? "walk" : "exterior");
  const [lb, setLb] = useState<{ items: LbItem[]; start: number; title: string } | null>(null);

  const open = (items: LbItem[], start: number, title = `${car.year} ${car.make} ${car.model}`) => setLb({ items, start, title });
  const photoItems = (list: typeof actual): LbItem[] => list.map((p) => ({ url: p.url, caption: angleLabel(p.angle) }));
  const tabs: { id: Tab; label: string; n: number }[] = [
    ...(hasWalk ? [{ id: "walk" as const, label: "8-angle walkaround", n: car.spin.length }] : []),
    { id: "exterior", label: "Exterior", n: exterior.length },
    { id: "interior", label: "Interior", n: interior.length },
    { id: "condition", label: "Condition", n: findingItems.length },
  ];

  return (
    <div className="stack" style={{ gap: 12 }}>
      {actual.length > 0 ? (
        <>
          <div className="gal-tabs" role="tablist" aria-label="Photos">
            {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} ({t.n})</button>)}
            {art && <button onClick={() => open([{ url: art.url!, caption: `AI-generated illustration of a ${car.year} ${car.make} ${car.model}. Not a photo of this car.`, badge: "AI-generated illustration" }], 0)}><span className="ai-badge">AI</span> AI-generated illustration (model preview)</button>}
          </div>
          {tab === "walk" && <Walkaround frames={car.spin} alt={`${car.year} ${car.make} ${car.model}`} onOpen={(i) => open(car.spin.map((u, k) => ({ url: u, caption: `Walkaround view ${k + 1} of ${car.spin.length}` })), i)} />}
          {tab === "exterior" && (exterior.length ? (
            <div className="stack" style={{ gap: 8 }}>
              <div className="gal-hero">
                <button onClick={() => open(photoItems(exterior), 0)} aria-label={`Open ${angleLabel(exterior[0].angle)} photo full size`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={exterior[0].url} alt={`${car.year} ${car.make} ${car.model}: ${angleLabel(exterior[0].angle)}`} fetchPriority="high" />
                </button>
                <div className="hud"><span className="pill" style={{ background: "rgb(8 9 11 / 0.7)" }}>Actual photo · {angleLabel(exterior[0].angle)}</span></div>
              </div>
              {exterior.length > 1 && <Grid items={photoItems(exterior)} onOpen={(i) => open(photoItems(exterior), i)} />}
            </div>
          ) : <p className="notice small">No exterior photos of this car yet.</p>)}
          {tab === "interior" && (interior.length ? <Grid items={photoItems(interior)} onOpen={(i) => open(photoItems(interior), i)} /> : <p className="notice small">No interior photos of this car yet. Ask to see it in person, or check the condition report for what the photos cover.</p>)}
          {tab === "condition" && (findingItems.length ? (
            <div className="gal-grid">
              {findingItems.map((f, i) => (
                <button key={f.id} onClick={() => open(findingItems.map((x) => ({ url: car.findingPhotos[x.photoId], caption: `${cap(human(x.damageType))} on ${human(x.panel)}: ${x.description}`, box: x.bbox, badge: x.verifyInPerson ? "Needs inspection" : undefined })), i)} aria-label={`Open the photo of the ${human(f.damageType)} on the ${human(f.panel)}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={car.findingPhotos[f.photoId]} alt="" loading="lazy" />
                  <span className="cap">{i + 1}. {cap(human(f.damageType))}</span>
                </button>
              ))}
            </div>
          ) : <p className="notice small">No damage was found in the photos. Areas the photos don&apos;t show are checked at inspection.</p>)}
        </>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {representative[0] ? (
            <div className="gal-hero">
              <button onClick={() => open(representative.map((p) => ({ url: p.url, caption: "Representative model photo, not this car", badge: "Model photo" })), 0)} aria-label="Open the representative model photo full size">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={representative[0].url} alt={`${car.year} ${car.make} ${car.model}, representative model photo (not this car)`} fetchPriority="high" />
              </button>
              <div className="hud"><span className="pill" style={{ background: "rgb(8 9 11 / 0.7)" }}>Representative model photo, not this car</span></div>
            </div>
          ) : art ? null : (
            <div className="gal-hero"><div style={{ aspectRatio: "16 / 10", display: "grid", placeItems: "center" }} className="muted">No photo available</div></div>
          )}
          {art && (
            <button className="btn btn-ghost" style={{ justifySelf: "start" }} onClick={() => open([{ url: art.url!, caption: `AI-generated illustration of a ${car.year} ${car.make} ${car.model}. Not a photo of this car.`, badge: "AI-generated illustration" }], 0)}>
              <span className="ai-badge">AI</span> AI-generated illustration (model preview)
            </button>
          )}
          {representative[0]?.credit && <p className="small muted">{representative[0].creditUrl ? <a href={representative[0].creditUrl} target="_blank" rel="noreferrer">Photo by {representative[0].credit}</a> : `Photo by ${representative[0].credit}`}{representative[0].license ? `, ${representative[0].license}` : ""}.</p>}
          {car.mediaNote && <p className="notice warn small">{car.mediaNote}</p>}
          <p className="small muted">No photos of this exact car yet, and no interior photos.</p>
        </div>
      )}
      {lb && <Lightbox items={lb.items} start={lb.start} title={lb.title} onClose={() => setLb(null)} />}
    </div>
  );
}

function Grid({ items, onOpen }: { items: LbItem[]; onOpen: (i: number) => void }) {
  return (
    <div className="gal-grid">
      {items.map((it, i) => (
        <button key={it.url} onClick={() => onOpen(i)} aria-label={`Open photo: ${it.caption}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={it.url} alt="" loading="lazy" />
          <span className="cap">{it.caption}</span>
        </button>
      ))}
    </div>
  );
}

/** 8 discrete views around the car: drag, swipe, buttons or arrow keys. First view loads first; the rest after. */
function Walkaround({ frames, alt, onOpen }: { frames: string[]; alt: string; onOpen: (i: number) => void }) {
  const [i, setI] = useState(0);
  const [ready, setReady] = useState(false);
  const drag = useRef<{ x: number; i: number; moved: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = frames.length;
  useEffect(() => {
    if (!ready) return;
    frames.slice(1).forEach((f) => { const im = new Image(); im.src = f; });
  }, [ready, frames]);
  const step = () => Math.max(30, (box.current?.clientWidth ?? 600) / (n * 1.2));
  const go = (d: number) => setI((k) => (k + d + n) % n);

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="gal-hero" ref={box} tabIndex={0} role="group" aria-roledescription="walkaround" aria-label={`${alt}: view ${i + 1} of ${n}. Use the left and right arrow keys to walk around the car.`}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } if (e.key === "Enter") onOpen(i); }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, i, moved: false }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const d = Math.round((drag.current.x - e.clientX) / step());
          if (d) drag.current.moved = true;
          setI((((drag.current.i + d) % n) + n) % n);
        }}
        onPointerUp={() => { const m = drag.current?.moved; drag.current = null; if (!m) onOpen(i); }}
        onPointerCancel={() => { drag.current = null; }}
        style={{ touchAction: "pan-y", cursor: "grab" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={frames[i]} alt={`${alt}, walkaround view ${i + 1} of ${n}`} draggable={false} fetchPriority={i === 0 ? "high" : "auto"} onLoad={() => setReady(true)} />
        <div className="hud"><span className="pill" style={{ background: "rgb(8 9 11 / 0.7)" }}>Actual photos · view {i + 1} of {n}</span></div>
      </div>
      <div className="walk-controls">
        <button className="btn btn-ghost btn-sm" onClick={() => go(-1)} aria-label="Previous view">‹ Turn left</button>
        <button className="btn btn-ghost btn-sm" onClick={() => go(1)} aria-label="Next view">Turn right ›</button>
        <button className="btn btn-ghost btn-sm" onClick={() => onOpen(i)}>Full size</button>
        <span className="small muted">Drag, swipe, or use ← → to walk around the car.</span>
      </div>
    </div>
  );
}
