// Deterministic pricing engine. No I/O, no LLM. Every number a seller sees comes from here.
import type { Comp, Finding, History, PricingPolicy, Valuation } from "./types";

export const DEFAULT_POLICY: PricingPolicy = {
  version: 1,
  listToSalePct: 0.04,
  mileageRate: { compact: 0.08, midsize: 0.1, suv: 0.1, large_suv: 0.12, pickup: 0.12, luxury: 0.14, default: 0.1 },
  baseRecon: 450,
  reconContingency: 1.2,
  holdingDays: 30,
  holdingPerDay: 22,
  fees: { pickup: 120, title: 95, listing: 135, payment: 50 },
  targetMarginPct: 0.08,
  minMarginPct: 0.04,
  floorPct: 0.72,
  maxStepUsd: 400,
  maxStepRoomPct: 0.4,
  acceptGapUsd: 250,
  maxRounds: 4,
  offerTtlDays: 7,
  historyAdj: { perAccidentPct: -0.06, multiOwnerPct: -0.02 },
  unseenZoneAllowance: 400,
};

/** Demo assumptions shown to sellers in the expandable breakdown. */
export function publishedAssumptions(policy: PricingPolicy = DEFAULT_POLICY) {
  const fees = policy.fees.pickup + policy.fees.title + policy.fees.listing + policy.fees.payment;
  return [
    { label: "Listing-to-sale discount", value: `${policy.listToSalePct * 100}% below the typical asking price` },
    { label: "Repair estimates", value: "Typical Dallas–Fort Worth independent-shop price ranges by damage type, severity and panel (team estimate, not quotes); we use the middle of the range" },
    { label: "Repair buffer", value: `+${Math.round((policy.reconContingency - 1) * 100)}% on found repairs, plus $${policy.baseRecon} standard reconditioning (detail, inspection, oil)` },
    { label: "Holding cost", value: `${policy.holdingDays} days × $${policy.holdingPerDay}/day = $${policy.holdingDays * policy.holdingPerDay}` },
    { label: "Fees", value: `$${fees} (pickup, title, listing, payment processing)` },
    { label: "Dealer margin", value: `${policy.targetMarginPct * 100}% of the expected sale price on the first offer` },
    { label: "Areas not photographed", value: `Up to $${policy.unseenZoneAllowance} per unseen side may come off at inspection if it has damage` },
  ];
}

export const roundDown50 = (n: number) => Math.floor(n / 50) * 50;

export function segmentFor(body: string | null | undefined, make?: string | null): string {
  const b = (body || "").toLowerCase();
  const lux = ["bmw", "mercedes-benz", "audi", "lexus", "porsche", "tesla", "genesis", "volvo", "acura", "infiniti", "cadillac", "lincoln"];
  if (make && lux.includes(make.toLowerCase())) return "luxury";
  if (b.includes("pickup") || b.includes("truck")) return "pickup";
  if (b.includes("suv") || b.includes("crossover") || b.includes("sport utility") || b.includes("mpv")) return "suv";
  if (b.includes("van")) return "large_suv";
  if (b.includes("hatch") || b.includes("coupe")) return "compact";
  if (b.includes("sedan")) return "midsize";
  return "default";
}

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
}

/** Median weighted toward nearby, recent comps. */
function weightedMedian(items: { v: number; w: number }[]) {
  const s = [...items].sort((a, b) => a.v - b.v);
  const total = s.reduce((a, b) => a + b.w, 0);
  let acc = 0;
  for (const it of s) {
    acc += it.w;
    if (acc >= total / 2) return Math.round(it.v);
  }
  return Math.round(s[s.length - 1]?.v ?? 0);
}

export type PriceInput = {
  miles: number;
  trim: string | null;
  body: string | null;
  make: string | null;
  comps: Comp[];
  findings: Finding[];
  history: History | null;
  policy?: PricingPolicy;
};

export function price(input: PriceInput): Valuation {
  const policy = input.policy ?? DEFAULT_POLICY;
  const segment = segmentFor(input.body, input.make);
  const rate = policy.mileageRate[segment] ?? policy.mileageRate.default;
  const reviewReasons: string[] = [];

  // 1. Adjust comps to the subject car.
  const comps = input.comps.map((c) => {
    const mileAdj = Math.round((c.miles - input.miles) * rate);
    const regionAdj = c.distanceMi != null && c.distanceMi > 150 ? -Math.round(c.listPrice * 0.01) : 0;
    return { ...c, adjustedPrice: c.listPrice + mileAdj + regionAdj };
  });
  if (comps.length < 3) reviewReasons.push("Fewer than 3 comparable listings");

  const adj = comps.map((c) => c.adjustedPrice).sort((a, b) => a - b);
  const marketMedian = weightedMedian(
    comps.map((c) => ({ v: c.adjustedPrice, w: 1 / (1 + (c.distanceMi ?? 50) / 100) / (1 + (c.daysOnMarket ?? 30) / 120) })),
  );
  const marketP25 = quantile(adj, 0.25);
  const marketP75 = quantile(adj, 0.75);

  // 2. History.
  let historyAdjPct = 0;
  const h = input.history;
  if (h) {
    if (h.titleBrand) reviewReasons.push(`Branded title: ${h.titleBrand}`);
    historyAdjPct += (h.accidents || 0) * policy.historyAdj.perAccidentPct;
    if ((h.owners ?? 1) >= 3) historyAdjPct += policy.historyAdj.multiOwnerPct;
  }
  const expectedSale = Math.round(marketMedian * (1 - policy.listToSalePct) * (1 + historyAdjPct));

  // 3. Costs. Recon comes from the recon table attached to each (de-duplicated) finding.
  // Findings marked "needs inspection" are too uncertain to price: listed, not deducted.
  const active = input.findings.filter((f) => !f.mergedInto && f.status !== "needs_inspection");
  const inspectionItems = input.findings.filter((f) => !f.mergedInto && f.status === "needs_inspection").map((f) => ({ findingId: f.id, label: `${humanize(f.damageType)}, ${humanize(f.panel)}`, low: f.reconLow, high: f.reconHigh }));
  const reconItems = active.map((f) => ({
    findingId: f.id,
    label: `${humanize(f.damageType)}, ${humanize(f.panel)}`,
    low: f.reconLow,
    high: f.reconHigh,
    mid: Math.round((f.reconLow + f.reconHigh) / 2),
  }));
  const reconFindingsMid = reconItems.reduce((a, r) => a + r.mid, 0);
  const reconTotal = Math.round(reconFindingsMid * policy.reconContingency) + policy.baseRecon;
  const holding = policy.holdingDays * policy.holdingPerDay;
  const fees = policy.fees.pickup + policy.fees.title + policy.fees.listing + policy.fees.payment;
  const targetMargin = Math.round(policy.targetMarginPct * expectedSale);
  const minMargin = Math.round(policy.minMarginPct * expectedSale);

  // 4. Offer, ceiling, floor.
  const rawOffer = expectedSale - reconTotal - holding - fees - targetMargin;
  const ceiling = roundDown50(expectedSale - reconTotal - holding - fees - minMargin);
  const floor = Math.round(policy.floorPct * expectedSale);
  const offer = roundDown50(Math.min(rawOffer, ceiling));
  if (offer < floor) reviewReasons.push("Offer would fall below our floor; a person should review this car");
  if (active.some((f) => f.severity >= 4)) reviewReasons.push("Major damage reported; inspection likely to change the price");

  const hardStop = offer < floor || comps.length < 3 || !!h?.titleBrand;
  return {
    segment,
    comps,
    marketMedian,
    marketP25,
    marketP75,
    historyAdjPct,
    expectedSale,
    reconItems,
    reconFindingsMid,
    reconTotal,
    holding,
    fees,
    targetMargin,
    minMargin,
    rawOffer,
    offer,
    ceiling,
    floor,
    rounding: offer - rawOffer,
    status: hardStop ? "needs_review" : "offer",
    reviewReasons,
    policyVersion: policy.version,
    inspectionItems,
  };
}

/** What the seller is allowed to see. Margin and ceiling never leave the server. */
export function sellerBreakdown(v: Valuation) {
  return {
    marketMedian: v.marketMedian,
    marketRange: [v.marketP25, v.marketP75] as [number, number],
    listToSaleNote: "Listings usually sell a little below their asking price",
    expectedSale: v.expectedSale,
    recon: v.reconItems.map((r) => ({ label: r.label, amount: r.mid })),
    reconBase: v.reconTotal - v.reconFindingsMid,
    reconTotal: v.reconTotal,
    resaleCostsAndSpread: v.holding + v.fees + v.targetMargin,
    rounding: v.rounding,
    offer: v.offer,
    compsCount: v.comps.length,
  };
}

export function humanize(s: string) {
  return s.replace(/_/g, " ").replace(/\bfl\b/i, "front-left").replace(/\bfr\b/i, "front-right").replace(/\brl\b/i, "rear-left").replace(/\brr\b/i, "rear-right");
}

export function gradeFor(reconFindingsMid: number, findings: Finding[]): "A" | "B" | "C" | "D" {
  const active = findings.filter((f) => !f.mergedInto && f.status !== "needs_inspection");
  const maxSev = active.reduce((m, f) => Math.max(m, f.severity), 0);
  if (reconFindingsMid <= 300 && maxSev < 3) return "A";
  if (reconFindingsMid <= 1000 && maxSev < 4) return "B";
  if (reconFindingsMid <= 2500 && maxSev < 5) return "C";
  return "D";
}

/** Standard amortized monthly payment. */
export function monthlyPayment(principal: number, aprPct: number, months: number) {
  const r = aprPct / 100 / 12;
  if (r === 0) return Math.round(principal / months);
  return Math.round((principal * r) / (1 - Math.pow(1 + r, -months)));
}
