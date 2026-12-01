"use client";
import { useMemo, useState } from "react";
import { human, cap } from "@/lib/format";

type Ph = { id: string; angle: string; url: string };
type F = { id: string; photoId: string; panel: string; damageType: string; severity: number; description: string; verifyInPerson: boolean; bbox?: { x: number; y: number; w: number; h: number } | null; reconLow?: number; reconHigh?: number; confidence?: number; status?: string; uncertainty?: string | null };

/**
 * Condition evidence: each finding drawn on the exact photo it came from.
 * Controlled (selected/onSelect) so other parts of the page can open a finding.
 */
export function PhotoPins({ photos, findings, selected, onSelect, flagged, onFlag, onOpen }: {
  photos: Ph[]; findings: F[]; selected?: string | null; onSelect?: (id: string) => void;
  flagged?: string[]; onFlag?: (id: string) => void; onOpen?: (photoId: string) => void;
}) {
  const [own, setOwn] = useState<string | null>(findings[0]?.id ?? null);
  const active = selected !== undefined ? selected : own;
  const [photoSel, setPhotoSel] = useState<string | undefined>(undefined);
  const activeFinding = findings.find((f) => f.id === active);
  const photo = photos.find((p) => p.id === (photoSel ?? activeFinding?.photoId)) ?? photos[0];
  const here = useMemo(() => findings.filter((f) => f.photoId === photo?.id), [findings, photo]);
  const choose = (id: string) => { setPhotoSel(undefined); (onSelect ?? setOwn)(id); };
  if (!photo) return <p className="muted">No photos for this car.</p>;

  return (
    <div className="split" style={{ alignItems: "start" }}>
      <div className="stack">
        <div className="photo-pins">
          <button className="photo-open" onClick={() => onOpen?.(photo.id)} aria-label={`Open ${human(photo.angle)} photo full size`} disabled={!onOpen}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={`Photo: ${human(photo.angle)}`} />
          </button>
          {here.map((f) =>
            f.bbox ? (
              <span key={f.id} className={`pin-box ${f.id === active ? "on" : ""} ${f.status === "needs_inspection" ? "soft" : ""}`} style={{ left: `${f.bbox.x * 100}%`, top: `${f.bbox.y * 100}%`, width: `${f.bbox.w * 100}%`, height: `${f.bbox.h * 100}%` }} aria-hidden />
            ) : null,
          )}
          {here.map((f) =>
            f.bbox ? (
              <button key={f.id} className={`pin ${f.status === "needs_inspection" ? "soft" : ""}`} style={{ left: `${(f.bbox.x + f.bbox.w / 2) * 100}%`, top: `${(f.bbox.y + f.bbox.h / 2) * 100}%` }} onClick={() => choose(f.id)} aria-label={`Finding ${findings.indexOf(f) + 1}: ${human(f.damageType)} on ${human(f.panel)}`}>
                {findings.indexOf(f) + 1}
              </button>
            ) : null,
          )}
        </div>
        <div className="thumbs" role="group" aria-label="Photos">
          {photos.map((p) => (
            <button key={p.id} aria-pressed={p.id === photo.id} onClick={() => setPhotoSel(p.id)} title={human(p.angle)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={human(p.angle)} loading="lazy" />
            </button>
          ))}
        </div>
        <p className="small muted">Photo: {cap(human(photo.angle))}.{onOpen ? " Click the photo to open it full size." : ""}</p>
      </div>
      <div className="findings" id="findings">
        {findings.length === 0 && <p className="muted">No visible damage in the photos. Areas the photos don&apos;t show, and anything mechanical, are checked at inspection.</p>}
        {findings.map((f, i) => (
          <div key={f.id} className={`finding ${active === f.id ? "on" : ""}`} id={`finding-${f.id}`}>
            <button className="finding-main" aria-pressed={active === f.id} onClick={() => choose(f.id)}>
              <span className={`sev sev-${f.severity}`} title={`Severity ${f.severity} of 5`}>{i + 1}</span>
              <span>
                <b>{cap(human(f.damageType))} · {human(f.panel)}</b>
                <span className="small muted" style={{ display: "block" }}>{f.description}</span>
                {f.status === "needs_inspection" ? <span className="pill amber" style={{ marginTop: 6 }}>Needs inspection · not priced</span> : null}
                {f.uncertainty && <span className="small muted" style={{ display: "block", marginTop: 4 }}>{f.uncertainty}</span>}
              </span>
              <span className="small muted num" style={{ textAlign: "right" }}>
                Sev {f.severity}/5
                {f.reconLow != null && f.reconHigh ? <><br />${f.reconLow.toLocaleString()}–${f.reconHigh.toLocaleString()}</> : null}
                {f.confidence != null ? <><br />{Math.round(f.confidence * 100)}% sure</> : null}
              </span>
            </button>
            {onFlag && (
              flagged?.includes(f.id)
                ? <span className="small muted">You flagged this. A team member will check it at inspection.</span>
                : <button className="link-btn small" onClick={() => onFlag(f.id)}>I don&apos;t think this is right</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
