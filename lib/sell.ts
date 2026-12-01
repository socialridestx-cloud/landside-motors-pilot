// Sell flow orchestration: photos → AI findings → VIN/recalls/comps/history → pricing → offer.
import { aiMode, imageBlock, structured, textBlock, type Part as Block } from "./ai/client";
import { DAMAGE_SYSTEM, FULL_ANALYSIS_SYSTEM, OFFER_EXPLAIN_SYSTEM, VEHICLE_ID_SYSTEM } from "./ai/prompts";
import { DamageBatchSchema, FullAnalysisSchema, OfferExplainSchema, VehicleIdSchema } from "./ai/schemas";
import { getComps, getHistory } from "./market";
import { decodeVin, isVin, recallsFor } from "./nhtsa";
import { DEFAULT_POLICY, gradeFor, humanize, price, sellerBreakdown } from "./pricing";
import { supportStatus } from "./catalog";
import { coverageFor, normalizeAnalysis, ZONE_LABEL, type PhotoEvidence } from "./evidence";
import { get, list, newId, put, readPhoto, update, keepPhoto } from "./store";
import { ANGLES, INTERIOR_ANGLES, type Finding, type InventoryCar, type Offer, type Photo, type Submission, type VisionId } from "./types";

const fmt = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export async function photoB64(p: Photo) {
  const buf = await readPhoto(p.path);
  if (!buf) throw new Error("Photo missing");
  return buf.toString("base64");
}

/**
 * Damage analysis for a small batch of photos (one model call; fewer calls fits free-tier rate limits).
 * Findings are stored on each photo's own record, with recon ranges from the table (never from the model).
 */
export async function analyzePhotos(submissionId: string, photoIds: string[]) {
  const sub = await get<Submission>("submissions", submissionId);
  if (!sub) throw new Error("Not found");
  const photos = (await Promise.all(photoIds.slice(0, 4).map((id) => get<Photo>("photos", id)))).filter((p): p is Photo => !!p && p.submissionId === submissionId);
  if (!photos.length) throw new Error("Not found");
  const results: PhotoEvidence[] = [];
  let ms = 0;

  if (aiMode() === "live") {
    const vehicle = [sub.statedYear, sub.statedMake, sub.statedModel].filter(Boolean).join(" ") || "unknown vehicle";
    const content: Block[] = [textBlock(`Vehicle (seller-entered): ${vehicle}\nYou will see ${photos.length} photos. Return one result per photo, using its photo_id.`)];
    for (const p of photos) {
      const angle = ANGLES.find((a) => a.id === p.angle);
      content.push(textBlock(`photo_id: ${p.id} — expected angle: ${angle?.label ?? p.angle}`));
      content.push(imageBlock(await photoB64(p)));
    }
    const r = await structured({ schema: DamageBatchSchema, system: DAMAGE_SYSTEM, content, effort: "medium", timeoutMs: 30_000 });
    ms = r.ms;
    results.push(...normalizeAnalysis(r.data.photos, photos));
  } else {
    for (const p of photos) results.push({ photoId: p.id, angle: p.angle, quality: { usable: true, issues: [] }, panelsVisible: [], findings: [], analyzed: false });
  }

  for (const r of results) await update<Photo>("photos", r.photoId, { quality: r.quality, findings: r.findings, analyzed: r.analyzed, analysisMs: ms, panelsVisible: r.panelsVisible });
  return { results, ms };
}

/**
 * Whole-car analysis in ONE model call: identity + per-photo condition. This is the default path
 * (2 calls per car in total, which fits free-tier rate limits); analyzePhotos is the fallback.
 */
export async function analyzeAll(submissionId: string) {
  const sub = await get<Submission>("submissions", submissionId);
  if (!sub) throw new Error("Not found");
  const photos = (await list<Photo>("photos", (p) => p.submissionId === submissionId)).sort(
    (a, b) => ANGLES.findIndex((x) => x.id === a.angle) - ANGLES.findIndex((x) => x.id === b.angle),
  );
  if (aiMode() !== "live") return { results: normalizeAnalysis([], photos), ms: 0, vehicle: null };
  const content: Block[] = [
    textBlock(`Seller entered: year=${sub.statedYear ?? "?"}, make=${sub.statedMake ?? "?"}, model=${sub.statedModel ?? "?"}, mileage=${sub.statedMileage}. Identify the vehicle independently.\nYou will see ${photos.length} photos. Return one "photos" result per photo, using its photo_id.`),
  ];
  for (const p of photos) {
    const angle = ANGLES.find((a) => a.id === p.angle);
    content.push(textBlock(`photo_id: ${p.id} — expected angle: ${angle?.label ?? p.angle}`));
    content.push(imageBlock(await photoB64(p)));
  }
  const r = await structured({ schema: FullAnalysisSchema, system: FULL_ANALYSIS_SYSTEM, content, effort: "medium", timeoutMs: 40_000, attempts: 1, maxTokens: 12000 });
  const v = r.data.vehicle;
  const vehicle: VisionId = { ...v, confidence: clamp(v.confidence, 0, 1), trim_confidence: clamp(v.trim_confidence, 0, 1) };
  const results = normalizeAnalysis(r.data.photos, photos);
  for (const x of results) await update<Photo>("photos", x.photoId, { quality: x.quality, findings: x.findings, analyzed: x.analyzed, analysisMs: r.ms, panelsVisible: x.panelsVisible });
  await update<Submission>("submissions", submissionId, { visionId: vehicle, timings: { ...sub.timings, analyze_all: r.ms } });
  return { results, ms: r.ms, vehicle };
}

/** Same damage seen in two photos counts once: keep the most confident finding per panel + type. */
export function dedupe(findings: Finding[]): Finding[] {
  const best = new Map<string, Finding>();
  for (const f of findings) {
    const k = `${f.panel}|${f.damageType}`;
    const cur = best.get(k);
    if (!cur || f.confidence > cur.confidence) best.set(k, f);
  }
  return findings.map((f) => {
    const keep = best.get(`${f.panel}|${f.damageType}`)!;
    return { ...f, mergedInto: keep.id === f.id ? null : keep.id };
  });
}

async function identify(sub: Submission, photos: Photo[]): Promise<VisionId | null> {
  if (aiMode() !== "live") return null;
  const order = ["front", "front_left", "rear", "left", "dashboard", "vin_plate"];
  const chosen = order.map((a) => photos.find((p) => p.angle === a)).filter(Boolean).slice(0, 6) as Photo[];
  if (!chosen.length) return null;
  const content: Block[] = [
    textBlock(`Seller entered: year=${sub.statedYear ?? "?"}, make=${sub.statedMake ?? "?"}, model=${sub.statedModel ?? "?"}, mileage=${sub.statedMileage}. Identify the vehicle independently.`),
  ];
  for (const p of chosen) {
    content.push(textBlock(`photo_id: ${p.id} (${p.angle})`));
    content.push(imageBlock(await photoB64(p)));
  }
  const r = await structured({ schema: VehicleIdSchema, system: VEHICLE_ID_SYSTEM, content, effort: "medium", timeoutMs: 25_000, attempts: 1 });
  return { ...r.data, confidence: clamp(r.data.confidence, 0, 1), trim_confidence: clamp(r.data.trim_confidence, 0, 1) };
}

function norm(s: string | null | undefined) {
  return (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export async function finalize(submissionId: string) {
  const sub0 = await get<Submission>("submissions", submissionId);
  if (!sub0) throw new Error("Not found");
  const t0 = Date.now();
  await update<Submission>("submissions", submissionId, { status: "analyzing" });
  const photos = await list<Photo>("photos", (p) => p.submissionId === submissionId);

  // Vision ID and VIN decode in parallel.
  const vinGuess = sub0.vin && isVin(sub0.vin) ? sub0.vin : null;
  const tId = Date.now();
  // Identity usually comes from the one-call analysis; only call the ID model if it is missing.
  const [visionId, vinData0] = await Promise.all([sub0.visionId ? Promise.resolve(sub0.visionId) : identify(sub0, photos).catch(() => null), vinGuess ? decodeVin(vinGuess).catch(() => null) : Promise.resolve(null)]);
  const msId = Date.now() - tId;
  let vinData = vinData0;
  if (!vinData && visionId?.visible_vin && isVin(visionId.visible_vin)) vinData = await decodeVin(visionId.visible_vin).catch(() => null);

  // Cross-check: VIN decode vs. vision vs. what the seller typed.
  const mismatches: string[] = [];
  const notes: string[] = [];
  let matchesVin: boolean | null = null;
  if (vinData?.ok && visionId) {
    const makeOk = norm(vinData.make).includes(norm(visionId.make)) || norm(visionId.make).includes(norm(vinData.make));
    const modelOk = norm(vinData.model).includes(norm(visionId.model)) || norm(visionId.model).includes(norm(vinData.model));
    const yearOk = vinData.modelYear == null || (vinData.modelYear >= visionId.year_min - 1 && vinData.modelYear <= visionId.year_max + 1);
    if (!makeOk) mismatches.push(`Photos look like a ${visionId.make}; the VIN says ${vinData.make}.`);
    if (!modelOk) mismatches.push(`Photos look like a ${visionId.model}; the VIN says ${vinData.model}.`);
    if (!yearOk) mismatches.push(`The VIN says ${vinData.modelYear}; the photos suggest ${visionId.year_min}–${visionId.year_max}.`);
    matchesVin = makeOk && modelOk && yearOk;
  }
  if (vinData?.ok && sub0.statedYear && vinData.modelYear && vinData.modelYear !== sub0.statedYear)
    mismatches.push(`You entered ${sub0.statedYear}; the VIN decodes to ${vinData.modelYear}. We'll use the VIN.`);
  if (visionId?.odometer && visionId.odometer < sub0.statedMileage * 0.95)
    mismatches.push(`The odometer photo reads about ${visionId.odometer.toLocaleString()} mi; you entered ${sub0.statedMileage.toLocaleString()} mi.`);
  // Seller-entered make/model vs. what the photos show (catches a wrong pick or a mixed-up photo set).
  if (visionId && visionId.confidence >= 0.7 && sub0.statedMake && sub0.statedModel && !sub0.fixture) {
    const makeOk = norm(visionId.make).includes(norm(sub0.statedMake)) || norm(sub0.statedMake).includes(norm(visionId.make));
    const modelOk = norm(visionId.model).includes(norm(sub0.statedModel)) || norm(sub0.statedModel).includes(norm(visionId.model));
    if (!makeOk || !modelOk) mismatches.push(`The photos look like a ${visionId.make} ${visionId.model}; you entered a ${sub0.statedMake} ${sub0.statedModel}. A team member will confirm before pricing.`);
  }
  if (!vinData?.ok) notes.push(sub0.vin ? "We couldn't decode that VIN, so specs come from the photos and your details." : "No VIN given, so specs come from the photos and your details. Adding the VIN makes the offer more accurate.");
  if (visionId?.needs_user_confirmation) notes.push("The AI wasn't fully sure of the model from the photos; please confirm the details at pickup.");

  const make = (vinData?.ok && vinData.make) || sub0.statedMake || visionId?.make || "Unknown";
  const model = (vinData?.ok && vinData.model) || sub0.statedModel || visionId?.model || "Unknown";
  const year = (vinData?.ok && vinData.modelYear) || sub0.statedYear || visionId?.year_max || new Date().getFullYear() - 5;
  const trim = (vinData?.ok && vinData.trim) || visionId?.likely_trim || null;
  const body = vinData?.bodyClass || visionId?.body_type || null;

  const tData = Date.now();
  const [recalls, compsRes] = await Promise.all([
    recallsFor(make, model, year).catch(() => []),
    getComps({ vin: vinData?.ok ? vinData.vin : null, make, model, year, miles: sub0.statedMileage, trim, zip: sub0.zip }),
  ]);
  const history = getHistory(vinData?.vin ?? null);

  const sub1 = (await get<Submission>("submissions", submissionId))!;
  const analyzed = await list<Photo>("photos", (p) => p.submissionId === submissionId);
  const findings = dedupe(analyzed.flatMap((p) => p.findings ?? []));
  const coverage = coverageFor(analyzed);
  const valuation = price({ miles: sub0.statedMileage, trim, body, make, comps: compsRes.comps, findings, history, policy: DEFAULT_POLICY });
  valuation.compsMeta = compsRes.meta;
  valuation.unseenAllowance = coverage.unseen.length * DEFAULT_POLICY.unseenZoneAllowance;

  // Cars we can't price automatically still get the photo review; a person sets the price.
  const catalog = sub0.fixture ? "supported" : vinData?.ok ? supportStatus(vinData.modelYear, vinData.make, vinData.model) : supportStatus(sub0.statedYear, sub0.statedMake, sub0.statedModel);
  const manualReview: string[] = [];
  if (catalog === "unsupported") manualReview.push(`We can't price a ${[year, make, model].join(" ")} automatically yet, so a team member will set the price from your photo report.`);
  if (catalog === "unknown_year" && !(vinData?.ok && vinData.modelYear)) manualReview.push("The model year isn't confirmed. Add the VIN or check the year, and a team member will confirm the price.");
  if (aiMode() === "live" && analyzed.every((p) => !p.analyzed)) manualReview.push("The photo review didn't run, so there's no condition check yet.");
  if (mismatches.some((m) => m.startsWith("The photos look like"))) manualReview.push("The car in the photos doesn't match the details entered.");
  if (analyzed.some((p) => p.quality?.issues.includes("different_vehicle"))) manualReview.push("At least one photo seems to show a different car.");
  if (aiMode() === "live" && analyzed.some((p) => p.analyzed) && coverage.seen.length === 0) manualReview.push("None of the photos were clear enough to check the condition. Retake them in daylight, or a team member reviews the car.");
  if (manualReview.length) { valuation.status = "needs_review"; valuation.reviewReasons = [...manualReview, ...valuation.reviewReasons]; }
  const grade = gradeFor(valuation.reconFindingsMid, findings);
  const active = findings.filter((f) => !f.mergedInto && f.status !== "needs_inspection");
  const unseenText = coverage.unseen.length ? ` Not photographed: ${coverage.unseen.map((z) => ZONE_LABEL[z]).join(", ")}.` : "";
  const gradeExplanation =
    active.length === 0
      ? `No visible damage in the areas photographed.${unseenText}`
      : `${active.length} item${active.length > 1 ? "s" : ""} found; the most serious is ${humanize(active.sort((a, b) => b.severity - a.severity)[0].damageType)} on the ${humanize(active[0].panel)}.${unseenText}`;

  const msData = Date.now() - tData;
  const tEx = Date.now();
  const explanation = await explain(valuation, compsRes.isSample).catch(() => templateExplanation(valuation, compsRes.isSample));
  const msExplain = Date.now() - tEx;

  let offerId: string | null = null;
  if (valuation.status === "offer") {
    const offer: Offer = {
      id: newId("o_"),
      submissionId,
      amount: valuation.offer,
      initialAmount: valuation.offer,
      ceiling: valuation.ceiling,
      status: "pending",
      round: 0,
      expiresAt: new Date(Date.now() + DEFAULT_POLICY.offerTtlDays * 86400_000).toISOString(),
      acceptedAmount: null,
      declineReason: null,
      createdAt: new Date().toISOString(),
    };
    await put("offers", offer);
    offerId = offer.id;
  }

  return update<Submission>("submissions", submissionId, {
    status: valuation.status === "offer" ? "offered" : "needs_review",
    vinData,
    visionId,
    idCheck: { matchesVin, mismatches, notes },
    recalls,
    history,
    findings,
    grade,
    gradeExplanation,
    valuation,
    explanation,
    offerId,
    statedMake: make,
    statedModel: model,
    statedYear: year,
    coverage,
    catalog,
    manualReview,
    aiMode: aiMode(),
    timings: { ...sub1.timings, identify: msId, data: msData, explain: msExplain, finalize: Date.now() - t0 },
  });
}

function breakdownLines(v: ReturnType<typeof sellerBreakdown>) {
  return [
    { label: "Expected sale price", effect_usd: v.expectedSale },
    ...v.recon.map((r) => ({ label: `Repair: ${r.label}`, effect_usd: -r.amount })),
    { label: "Standard reconditioning (detail, inspection, oil)", effect_usd: -(v.reconTotal - v.recon.reduce((a, r) => a + r.amount, 0)) },
    { label: "Resale costs and dealer spread", effect_usd: -v.resaleCostsAndSpread },
    ...(v.rounding ? [{ label: "Rounding", effect_usd: v.rounding }] : []),
  ];
}

async function explain(v: Submission["valuation"] & object, isSample: boolean) {
  if (aiMode() !== "live") return templateExplanation(v, isSample);
  const b = sellerBreakdown(v);
  const payload = {
    market_value_median: fmt(b.marketMedian),
    market_value_range: `${fmt(b.marketRange[0])} to ${fmt(b.marketRange[1])}`,
    comparable_listings: b.compsCount,
    comps_are_sample_data: isSample,
    expected_sale_price: fmt(b.expectedSale),
    lines: breakdownLines(b).map((l) => ({ label: l.label, effect_usd: l.effect_usd, shown_as: fmt(Math.abs(l.effect_usd)) })),
    offer: fmt(b.offer),
  };
  const r = await structured({ schema: OfferExplainSchema, system: OFFER_EXPLAIN_SYSTEM, content: [textBlock(JSON.stringify(payload, null, 2))], effort: "low", maxTokens: 4000, timeoutMs: 15_000, attempts: 1 });
  // Validator: every dollar figure must come from the breakdown.
  const allowed = new Set([b.marketMedian, b.marketRange[0], b.marketRange[1], b.expectedSale, b.offer, b.reconTotal, b.resaleCostsAndSpread, Math.abs(b.rounding), ...b.recon.map((x) => x.amount), ...breakdownLines(b).map((l) => Math.abs(l.effect_usd))]);
  const text = `${r.data.headline} ${r.data.summary} ${r.data.factors.map((f) => f.reason).join(" ")}`;
  const nums = [...text.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)/g)].map((m) => Number(m[1].replace(/,/g, "")));
  const factorOk = r.data.factors.every((f) => allowed.has(Math.abs(f.effect_usd)));
  if (!nums.every((n) => allowed.has(n)) || !factorOk) return templateExplanation(v, isSample);
  return r.data;
}

export function templateExplanation(v: NonNullable<Submission["valuation"]>, isSample: boolean) {
  const b = sellerBreakdown(v);
  return {
    headline: `Our offer: ${fmt(b.offer)}`,
    summary: `We compared your car with ${b.compsCount} similar listings${isSample ? " (sample data in this demo)" : ""}. Similar cars are listed around ${fmt(b.marketMedian)}, and listings usually sell a little below asking, so we expect about ${fmt(b.expectedSale)} at resale. We subtract the repairs we found and standard reconditioning, plus the costs of holding and reselling the car. The price is confirmed at pickup with a quick inspection.`,
    factors: breakdownLines(b).map((l) => ({ label: l.label, effect_usd: l.effect_usd, reason: l.effect_usd < 0 ? "Subtracted from the expected sale price." : "What similar cars sell for after typical negotiation." })),
  };
}

/** Accepting creates the purchase and lists the car in inventory with its photos and condition report. */
export async function acceptToInventory(sub: Submission, acceptedAmount: number): Promise<InventoryCar> {
  if (sub.inventoryId) return (await get<InventoryCar>("inventory", sub.inventoryId))!;
  const photos = await list<Photo>("photos", (p) => p.submissionId === sub.id);
  const url = (p: Photo) => `/api/photos/${p.path}`;
  const perimeter = ANGLES.filter((a) => a.spin !== null).map((a) => photos.find((p) => p.angle === a.id)).filter(Boolean) as Photo[];
  const v = sub.valuation!;
  const listPrice = Math.max(acceptedAmount + 1500, Math.round(v.marketMedian / 100) * 100 - 5);
  const car: InventoryCar = {
    id: newId("c_"),
    submissionId: sub.id,
    source: "seller",
    vin: sub.vinData?.vin ?? null,
    year: sub.statedYear ?? sub.visionId?.year_max ?? 0,
    make: sub.statedMake ?? "",
    model: sub.statedModel ?? "",
    trim: sub.vinData?.trim ?? sub.visionId?.likely_trim ?? null,
    body: sub.vinData?.bodyClass ?? sub.visionId?.body_type ?? "",
    miles: sub.statedMileage,
    color: sub.visionId?.color ?? "",
    drive: sub.vinData?.driveType ?? null,
    engine: sub.vinData?.engine ?? null,
    price: listPrice,
    cost: acceptedAmount,
    grade: sub.grade,
    photos: photos.map((p) => ({ url: url(p), angle: p.angle, kind: "actual" as const })),
    spin: perimeter.length >= 4 ? perimeter.map(url) : [],
    findings: sub.findings.filter((f) => !f.mergedInto).map(({ id, panel, damageType, severity, description, verifyInPerson, bbox, photoId }) => ({ id, panel, damageType, severity, description, verifyInPerson, bbox, photoId })),
    // Seller details (ZIP, email, offer history) are never copied onto the public listing.
    findingPhotos: Object.fromEntries(photos.map((p) => [p.id, url(p)])),
    recalls: sub.recalls,
    comps: v.comps,
    marketMedian: v.marketMedian,
    status: "review", // every car waits for team approval before it is public, demo cars included
    photoIsModel: false,
    highlights: [
      sub.grade ? `Condition grade ${sub.grade} from the photo review` : "",
      sub.coverage?.unseen.length ? `Not photographed: ${sub.coverage.unseen.map((z) => ZONE_LABEL[z]).join(", ")}` : "",
      photos.some((p) => INTERIOR_ANGLES.includes(p.angle)) ? "" : "No interior photos",
      sub.recalls.length ? `${sub.recalls.length} model-year recall${sub.recalls.length > 1 ? "s" : ""} to check by VIN` : "No model-year recalls found",
    ].filter(Boolean),
    art: null,
    createdAt: new Date().toISOString(),
  };
  await Promise.all(photos.map((p) => keepPhoto(p.path))); // we bought the car: its photos no longer expire
  await put("inventory", car);
  await update<Submission>("submissions", sub.id, { inventoryId: car.id });
  return car;
}
