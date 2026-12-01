import { describe, expect, it } from "vitest";
import { coverageFor, normalizeAnalysis, toBox, type RawPhotoResult } from "../lib/evidence";
import { DEFAULT_POLICY, price, publishedAssumptions } from "../lib/pricing";
import { cleanComps, getComps } from "../lib/market";
import { supportStatus, makesFor, modelsFor } from "../lib/catalog";
import { reconRange } from "../lib/recon";
import type { Comp, Finding } from "../lib/types";

const photos = [{ id: "p1", angle: "front_right" as const }, { id: "p2", angle: "front" as const }];
const raw = (over: Partial<RawPhotoResult> & { photo_id: string }): RawPhotoResult => ({
  angle_matches: true, observed_angle: "front", quality: { usable: true, issues: [] }, panels_visible: [], no_damage_visible: false, findings: [], ...over,
});
const f = (over: Partial<RawPhotoResult["findings"][number]> = {}) => ({ panel: "hood", location_detail: "", damage_type: "dent", severity: 3, size: "medium_2_6in", confidence: 0.9, box_2d: [400, 300, 600, 700], description: "Dent on the hood.", ...over });

describe("model output validation", () => {
  it("drops results for photo ids we never sent, and marks unanswered photos as not analyzed", () => {
    const out = normalizeAnalysis([raw({ photo_id: "p1", findings: [f()] }), raw({ photo_id: "p_invented", findings: [f({ panel: "roof" })] })], photos);
    expect(out.map((o) => o.photoId)).toEqual(["p1", "p2"]);
    expect(out[0].findings).toHaveLength(1);
    expect(out[1].analyzed).toBe(false);
    expect(out.flatMap((o) => o.findings).some((x) => x.panel === "roof")).toBe(false);
  });
  it("repair costs come from the table, never from the model", () => {
    const [x] = normalizeAnalysis([raw({ photo_id: "p1", findings: [f()] })], photos)[0].findings;
    expect([x.reconLow, x.reconHigh]).toEqual(reconRange("dent", 3, "hood"));
  });
  it("low-confidence findings and findings on unreadable photos need inspection and are not priced", () => {
    const out = normalizeAnalysis([
      raw({ photo_id: "p1", findings: [f({ confidence: 0.4 })] }),
      raw({ photo_id: "p2", quality: { usable: false, issues: ["blurry"] }, findings: [f({ panel: "front_bumper", damage_type: "scratch" })] }),
    ], photos);
    const all = out.flatMap((o) => o.findings);
    expect(all.every((x) => x.status === "needs_inspection")).toBe(true);
    expect(out[1].panelsVisible).toEqual([]); // an unreadable photo covers nothing
    const v = price({ miles: 50000, trim: null, body: "suv", make: "Toyota", comps: [1, 2, 3].map((i) => comp(20000 + i * 100, 50000, i)), findings: all, history: null });
    expect(v.reconItems).toHaveLength(0);
    expect(v.inspectionItems).toHaveLength(2);
  });
  it("converts Gemini [ymin, xmin, ymax, xmax] 0–1000 boxes and rejects bad ones", () => {
    expect(toBox([100, 200, 300, 600])).toEqual({ x: 0.2, y: 0.1, w: 0.4, h: 0.2 });
    expect(toBox([300, 600, 100, 200])).toEqual({ x: 0.2, y: 0.1, w: 0.4, h: 0.2 });
    expect(toBox([1, 2, 3])).toBeNull();
    expect(toBox([5, 5, 5, 5])).toBeNull();
  });
});

describe("coverage: an unseen side is never reported as clear", () => {
  it("front-corner photo only → rear unseen, not adequate", () => {
    const c = coverageFor([{ id: "p1", analyzed: true, quality: { usable: true, issues: [] }, panelsVisible: ["front_bumper", "hood", "fender_fr", "door_fr"] }]);
    expect(c.seen).toEqual(["front", "right"]);
    expect(c.unseen).toEqual(["rear", "left"]);
    expect(c.adequate).toBe(false);
  });
  it("photos that were not analyzed cover nothing", () => {
    expect(coverageFor([{ id: "p1", analyzed: false, panelsVisible: ["hood"] }]).seen).toEqual([]);
  });
});

const comp = (listPrice: number, miles: number, i: number, over: Partial<Comp> = {}): Comp => ({
  source: "t", sourceId: `c${i}`, url: null, year: 2020, make: "Toyota", model: "RAV4", trim: null, miles, listPrice, distanceMi: 10, daysOnMarket: 10, isSample: true, ...over,
});

describe("comparable listings", () => {
  it("removes duplicates and stale listings and counts exact vs broadened matches", () => {
    const r = cleanComps([comp(20000, 1, 1), comp(20000, 1, 1), comp(21000, 1, 2, { daysOnMarket: 200 }), comp(22000, 1, 3, { year: 2019, match: undefined })], 2020);
    expect(r.comps).toHaveLength(2);
    expect(r.dupes).toBe(1);
    expect(r.stale).toBe(1);
    expect(r.comps.find((c) => c.year === 2019)?.match).toBe("broadened");
  });
  it("without a data provider, comps are labeled sample asking prices with source, date and radius", async () => {
    const r = await getComps({ vin: null, make: "Toyota", model: "RAV4", year: 2017, miles: 61000, trim: null, zip: "75235" });
    expect(r.isSample).toBe(true);
    expect(r.comps.every((c) => c.isSample && c.priceType === "asking")).toBe(true);
    expect(r.meta.source).toMatch(/sample/i);
    expect(r.meta.radiusMi).toBeGreaterThan(0);
    expect(r.meta.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("publishes the demo assumptions (repairs, holding, margin)", () => {
    const labels = publishedAssumptions(DEFAULT_POLICY).map((a) => a.label);
    expect(labels).toEqual(expect.arrayContaining(["Repair estimates", "Holding cost", "Dealer margin", "Areas not photographed"]));
  });
});

describe("vehicle catalog", () => {
  it("knows supported models and their years", () => {
    expect(supportStatus(2017, "Toyota", "RAV4")).toBe("supported");
    expect(supportStatus(2019, "Mazda", "CX-30")).toBe("unsupported"); // CX-30 starts in 2020
    expect(supportStatus(null, "Mazda", "CX-30")).toBe("unknown_year");
    expect(supportStatus(2020, "Chevrolet", "Silverado 1500")).toBe("unsupported");
  });
  it("filters makes by year and models by make", () => {
    expect(makesFor(2015)).toContain("Toyota");
    expect(modelsFor(2015, "Mazda")).not.toContain("CX-30");
    expect(modelsFor(2024, "Mazda")).toContain("CX-90");
    expect(modelsFor(2024, "Nope")).toEqual([]);
  });
});

describe("pricing integrity with evidence", () => {
  it("every priced repair line traces to a confirmed finding", () => {
    const fd = (id: string, status: Finding["status"]): Finding => ({ id, photoId: "p1", panel: "hood", locationDetail: "", damageType: "dent", severity: 3, size: "", confidence: 0.9, description: "", verifyInPerson: false, reconLow: 400, reconHigh: 800, status });
    const v = price({ miles: 50000, trim: null, body: "suv", make: "Toyota", comps: [1, 2, 3].map((i) => comp(20000 + i * 100, 50000, i)), findings: [fd("a", "confirmed"), fd("b", "needs_inspection")], history: null });
    expect(v.reconItems.map((r) => r.findingId)).toEqual(["a"]);
    expect(v.inspectionItems?.map((r) => r.findingId)).toEqual(["b"]);
    expect(v.offer).toBeLessThanOrEqual(v.ceiling);
  });
});
