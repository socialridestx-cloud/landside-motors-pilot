// Market comps and vehicle history.
// Real comps: MarketCheck Price API (needs MARKETCHECK_API_KEY). Without a key we fall back to a
// clearly labeled SAMPLE set generated from a small reference table, so the demo still works.
import type { Comp, CompsMeta, History } from "./types";

type Ref = { msrp: number; segment: "economy" | "mainstream" | "truck" | "premium" };
// Approximate new-vehicle base prices for the reference table [ASSUMPTION: rough MSRP, used only for SAMPLE comps].
export const REF: Record<string, Ref> = {
  "toyota rav4": { msrp: 30000, segment: "mainstream" }, "toyota camry": { msrp: 28000, segment: "mainstream" },
  "toyota corolla": { msrp: 22500, segment: "economy" }, "toyota highlander": { msrp: 40000, segment: "mainstream" },
  "toyota tacoma": { msrp: 33000, segment: "truck" }, "honda cr-v": { msrp: 31000, segment: "mainstream" },
  "honda civic": { msrp: 25000, segment: "economy" }, "honda accord": { msrp: 29000, segment: "mainstream" },
  "honda pilot": { msrp: 41000, segment: "mainstream" }, "mazda cx-5": { msrp: 30000, segment: "mainstream" },
  "mazda cx-30": { msrp: 26000, segment: "mainstream" }, "mazda cx-90": { msrp: 40000, segment: "mainstream" },
  "mazda cx-50": { msrp: 31000, segment: "mainstream" }, "nissan pathfinder": { msrp: 38000, segment: "mainstream" },
  "nissan kicks": { msrp: 22000, segment: "economy" }, "nissan rogue": { msrp: 30000, segment: "mainstream" },
  "nissan altima": { msrp: 27000, segment: "mainstream" }, "kia sorento": { msrp: 32000, segment: "mainstream" },
  "kia sportage": { msrp: 29000, segment: "mainstream" }, "kia telluride": { msrp: 38000, segment: "mainstream" },
  "hyundai tucson": { msrp: 29000, segment: "mainstream" }, "hyundai santa fe": { msrp: 34000, segment: "mainstream" },
  "hyundai elantra": { msrp: 22000, segment: "economy" }, "ford f-150": { msrp: 42000, segment: "truck" },
  "ford explorer": { msrp: 40000, segment: "mainstream" }, "ford escape": { msrp: 30000, segment: "mainstream" },
  "chevrolet silverado 1500": { msrp: 42000, segment: "truck" }, "chevrolet equinox": { msrp: 29000, segment: "mainstream" },
  "jeep grand cherokee": { msrp: 42000, segment: "mainstream" }, "jeep wrangler": { msrp: 36000, segment: "truck" },
  "subaru outback": { msrp: 31000, segment: "mainstream" }, "subaru forester": { msrp: 30000, segment: "mainstream" },
  "tesla model 3": { msrp: 42000, segment: "premium" }, "tesla model y": { msrp: 47000, segment: "premium" },
  "bmw x3": { msrp: 50000, segment: "premium" }, "lexus rx": { msrp: 52000, segment: "premium" },
  "ram 1500": { msrp: 43000, segment: "truck" }, "volkswagen tiguan": { msrp: 30000, segment: "mainstream" },
};

const RETAIN = { economy: [0.86, 0.92], mainstream: [0.85, 0.93], truck: [0.88, 0.93], premium: [0.8, 0.89] } as const;

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

export function sampleRetailValue(make: string, model: string, year: number, miles: number) {
  const key = `${make} ${model}`.toLowerCase();
  const ref = REF[key] ?? Object.entries(REF).find(([k]) => key.includes(k.split(" ")[1] ?? "#"))?.[1] ?? { msrp: 30000, segment: "mainstream" as const };
  const age = Math.max(0, new Date().getFullYear() - year);
  const [y1, yN] = RETAIN[ref.segment];
  let value = ref.msrp * (age >= 1 ? y1 : 1) * Math.pow(yN, Math.max(0, age - 1)) * Math.pow(1.03, Math.min(age, 5)); // recent used-price inflation, capped for old cars
  const expectedMiles = Math.max(1, age) * 12500;
  value -= (miles - expectedMiles) * 0.09;
  return Math.max(3000, Math.round(value / 50) * 50);
}

export function sampleComps(make: string, model: string, year: number, miles: number, trim: string | null, zip: string): Comp[] {
  const rnd = hash(`${make}|${model}|${year}|${zip}`);
  const base = sampleRetailValue(make, model, year, miles);
  return Array.from({ length: 6 }, (_, i) => {
    const m = Math.max(1000, Math.round((miles + (rnd() - 0.5) * 24000) / 100) * 100);
    const listPrice = Math.round((base + (miles - m) * 0.1 + (rnd() - 0.45) * base * 0.06) / 5) * 5 - (rnd() < 0.5 ? 5 : 0);
    return {
      source: "Sample comps (demo data)",
      sourceId: `S-${year}-${i + 1}`,
      url: null,
      year,
      make,
      model,
      trim,
      miles: m,
      listPrice,
      distanceMi: Math.round(5 + rnd() * 60),
      daysOnMarket: Math.round(4 + rnd() * 50),
      isSample: true,
      priceType: "asking" as const,
      observedAt: new Date().toISOString().slice(0, 10),
      match: "exact" as const,
    };
  });
}

/** MarketCheck Price API with comparables (Premium tier). Returns null when unavailable. */
export async function marketcheckComps(vin: string, miles: number, zip: string): Promise<Comp[] | null> {
  const key = process.env.MARKETCHECK_API_KEY;
  if (!key) return null;
  try {
    const u = new URL("https://mc-api.marketcheck.com/v2/predict/car/us/marketcheck_price/comparables");
    u.search = new URLSearchParams({ api_key: key, vin, miles: String(miles), zip, dealer_type: "independent" }).toString();
    const r = await fetch(u, { headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    const j = await r.json();
    const list = j?.comparables?.listings ?? j?.listings ?? [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- third-party JSON, fields checked below
    const comps: Comp[] = list.slice(0, 12).map((l: Record<string, any>) => ({
      source: "MarketCheck",
      sourceId: String(l.id ?? l.vin ?? ""),
      url: l.vdp_url ?? null,
      year: Number(l.build?.year ?? 0),
      make: l.build?.make ?? "",
      model: l.build?.model ?? "",
      trim: l.build?.trim ?? null,
      miles: Number(l.miles ?? 0),
      listPrice: Number(l.price ?? 0),
      distanceMi: l.dist != null ? Math.round(Number(l.dist)) : null,
      daysOnMarket: l.dom != null ? Number(l.dom) : null,
      isSample: false,
      priceType: "asking" as const,
      observedAt: l.last_seen_at_date ? String(l.last_seen_at_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
      match: "exact" as const,
    }));
    return comps.filter((c) => c.listPrice > 1000 && c.miles > 0);
  } catch {
    return null;
  }
}

export const COMP_RADIUS_MI = 75;
export const STALE_DAYS = 120;

/** Drops duplicate listings (same id) and stale ones (on the market too long to reflect today's prices). */
export function cleanComps(comps: Comp[], year: number) {
  const seen = new Set<string>();
  let dupes = 0, stale = 0;
  const out: Comp[] = [];
  for (const c of comps) {
    const key = c.sourceId || `${c.year}|${c.miles}|${c.listPrice}`;
    if (seen.has(key)) { dupes++; continue; }
    seen.add(key);
    if ((c.daysOnMarket ?? 0) > STALE_DAYS) { stale++; continue; }
    out.push({ ...c, match: c.match ?? (c.year === year ? "exact" : "broadened") });
  }
  return { comps: out, dupes, stale };
}

export async function getComps(opts: { vin: string | null; make: string; model: string; year: number; miles: number; trim: string | null; zip: string }) {
  let raw: Comp[] | null = null;
  if (opts.vin) raw = await marketcheckComps(opts.vin, opts.miles, opts.zip);
  const isSample = !(raw && raw.length >= 3);
  const { comps, dupes, stale } = cleanComps(isSample ? sampleComps(opts.make, opts.model, opts.year, opts.miles, opts.trim, opts.zip) : raw!, opts.year);
  const meta: CompsMeta = {
    source: isSample ? "Sample comparable listings generated for this demo (not real ads)" : "MarketCheck dealer listings",
    isSample, retrievedAt: new Date().toISOString().slice(0, 10), radiusMi: COMP_RADIUS_MI, priceType: "asking",
    exact: comps.filter((c) => c.match === "exact").length, broadened: comps.filter((c) => c.match === "broadened").length,
    droppedDuplicates: dupes, droppedStale: stale,
  };
  return { comps, isSample, meta };
}

/** Vehicle history. VinAudit (NMVTIS) pricing is not public, so the demo uses a labeled sample record. */
export function getHistory(vin: string | null): History {
  const rnd = hash(vin ?? "no-vin");
  const r = rnd();
  return { source: "Sample history (demo data)", isSample: true, owners: r < 0.7 ? 1 : 2, accidents: r > 0.9 ? 1 : 0, titleBrand: null, lastOdometer: null };
}
