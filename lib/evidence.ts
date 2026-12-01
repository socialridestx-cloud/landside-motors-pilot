// Turns raw model output into evidence records, and works out what the photos actually cover.
// Pure functions (no I/O) so they can be tested directly.
import { reconRange } from "./recon";
import { newId } from "./store";
import { ZONES, type Coverage, type Finding, type Photo, type Zone } from "./types";

type RawFinding = { panel: string; location_detail: string; damage_type: string; severity: number; size: string; confidence: number; box_2d?: number[] | null; description: string };

/** Model boxes are [ymin, xmin, ymax, xmax] on 0–1000; we store fractions {x, y, w, h}. Bad boxes become null. */
export function toBox(b: number[] | null | undefined) {
  if (!b || b.length !== 4 || b.some((n) => !Number.isFinite(n))) return null;
  const [y0, x0, y1, x1] = b.map((n) => clamp(n, 0, 1000) / 1000);
  const r = (n: number) => Math.round(n * 10000) / 10000;
  const x = r(Math.min(x0, x1)), y = r(Math.min(y0, y1)), w = r(Math.abs(x1 - x0)), h = r(Math.abs(y1 - y0));
  return w < 0.005 || h < 0.005 ? null : { x, y, w, h };
}
export type RawPhotoResult = { photo_id: string; angle_matches: boolean; observed_angle: string; quality: { usable: boolean; issues: string[] }; panels_visible?: string[]; same_vehicle?: boolean; no_damage_visible: boolean; findings: RawFinding[] };
export type PhotoEvidence = { photoId: string; angle: string; quality: { usable: boolean; issues: string[] }; panelsVisible: string[]; findings: Finding[]; analyzed: boolean };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Below this confidence a finding is not priced; it is listed for in-person inspection. */
export const CONFIDENCE_TO_PRICE = 0.6;

/**
 * Validates the model's per-photo results against the photos we actually sent.
 * Results for unknown photo ids are dropped; photos without a result are marked "not analyzed".
 * Findings on unusable photos, or below the confidence bar, become "needs inspection".
 */
export function normalizeAnalysis(raw: RawPhotoResult[], photos: Pick<Photo, "id" | "angle">[]): PhotoEvidence[] {
  const byId = new Map(raw.filter((r) => photos.some((p) => p.id === r.photo_id)).map((r) => [r.photo_id, r]));
  return photos.map((p) => {
    const d = byId.get(p.id);
    if (!d) return { photoId: p.id, angle: p.angle, quality: { usable: true, issues: [] }, panelsVisible: [], findings: [], analyzed: false };
    const quality = { usable: d.quality.usable, issues: [...d.quality.issues] };
    if (!d.angle_matches && !quality.issues.includes("wrong_angle")) quality.issues.push("wrong_angle");
    // A photo of a different car can't count as evidence for this one.
    if (d.same_vehicle === false) { quality.usable = false; quality.issues.push("different_vehicle"); }
    const findings: Finding[] = d.findings.map((f) => {
      const severity = clamp(Math.round(f.severity), 1, 5);
      const confidence = clamp(f.confidence, 0, 1);
      const [lo, hi] = reconRange(f.damage_type, severity, f.panel);
      const bbox = toBox(f.box_2d);
      const uncertainty = !quality.usable ? `Photo is hard to read (${quality.issues.join(", ") || "quality"})` : confidence < CONFIDENCE_TO_PRICE ? "The AI wasn't sure this is damage (could be a reflection or dirt)" : null;
      return {
        id: newId("f_"), photoId: p.id, panel: f.panel, locationDetail: f.location_detail, damageType: f.damage_type, severity, size: f.size, confidence, bbox,
        description: f.description, verifyInPerson: !!uncertainty, reconLow: lo, reconHigh: hi, status: uncertainty ? "needs_inspection" : "confirmed", uncertainty,
      };
    });
    // A panel with a finding was seen, even if the model forgot to list it.
    const panelsVisible = [...new Set([...(d.panels_visible ?? []), ...findings.map((f) => f.panel)])];
    return { photoId: p.id, angle: p.angle, quality, panelsVisible: quality.usable ? panelsVisible : [], findings, analyzed: true };
  });
}

/** Which sides of the car the usable, analyzed photos show. An unseen side is never reported as clear. */
export function coverageFor(photos: Pick<Photo, "id" | "panelsVisible" | "quality" | "analyzed">[]): Coverage {
  const seenPanels = new Set(photos.filter((p) => p.analyzed && p.quality?.usable !== false).flatMap((p) => p.panelsVisible ?? []));
  const zones = Object.keys(ZONES) as Zone[];
  const seen = zones.filter((z) => (ZONES[z] as readonly string[]).some((panel) => seenPanels.has(panel)));
  return {
    seen,
    unseen: zones.filter((z) => !seen.includes(z)),
    adequate: seen.length === zones.length,
    unusablePhotos: photos.filter((p) => p.analyzed && p.quality?.usable === false).map((p) => p.id),
  };
}

export const ZONE_LABEL: Record<Zone, string> = { front: "front", rear: "rear", left: "driver side", right: "passenger side" };
