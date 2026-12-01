// Shared server helpers for route handlers: JSON errors, rate limits, seller-safe views.
import { publishedAssumptions, sellerBreakdown } from "./pricing";
import { bump, count, get, list } from "./store";
import type { InventoryCar, NegotiationTurn, Offer, Photo, Submission } from "./types";
import { aiMode } from "./ai/client";

export const json = (data: unknown, status = 200) => Response.json(data, { status });
export const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}
const day = () => new Date().toISOString().slice(0, 10);

/** Per-IP and site-wide daily limits that protect the public demo from runaway AI cost. */
export async function checkLimits(req: Request, kind: "submission" | "chat" | "nego") {
  if (process.env.LM_NO_LIMITS === "1" && !process.env.VERCEL) return null; // local evaluation runs only
  const ip = clientIp(req);
  const perIp = { submission: 8, chat: 80, nego: 60 }[kind];
  const site = kind === "submission" ? Number(process.env.DAILY_SUBMISSION_CAP || 60) : kind === "chat" ? 1500 : 800;
  if ((await count(`${kind}:${ip}:${day()}`)) >= perIp) return "You've reached today's demo limit from this connection. Please try again tomorrow.";
  if ((await count(`${kind}:all:${day()}`)) >= site) return "The demo has reached today's usage limit. Please try again tomorrow.";
  await bump(`${kind}:${ip}:${day()}`);
  await bump(`${kind}:all:${day()}`);
  return null;
}

/**
 * Who may upload their own photos. On the free Gemini tier Google may keep and review submitted
 * images and asks users not to send personal information, so the public site uses team-approved
 * sample cars unless the team turns on a pilot code (PILOT_CODE) or a paid tier (ALLOW_UPLOADS=1).
 * Local development always allows uploads.
 */
export function uploadMode(): "open" | "code" | "off" {
  if (process.env.ALLOW_UPLOADS === "1" || !process.env.VERCEL) return "open";
  return process.env.PILOT_CODE ? "code" : "off";
}
export function uploadAllowed(code: string | null | undefined) {
  const mode = uploadMode();
  return mode === "open" || (mode === "code" && !!code && code === process.env.PILOT_CODE);
}

/** Photo storage budget: keeps the free Redis tier (256 MB) from filling up. Photos expire after 7 days,
 *  so 30 MB/day site-wide caps stored seller photos at about 210 MB. */
export async function checkUploadBudget(req: Request, bytes: number) {
  if (process.env.LM_NO_LIMITS === "1" && !process.env.VERCEL) return null;
  const ip = clientIp(req);
  const perIp = 15 * 1024 * 1024, site = Number(process.env.DAILY_UPLOAD_MB || 30) * 1024 * 1024;
  if ((await count(`upbytes:${ip}:${day()}`)) + bytes > perIp) return "You've uploaded today's limit of photos from this connection. Please try again tomorrow.";
  if ((await count(`upbytes:all:${day()}`)) + bytes > site) return "The demo has reached today's photo upload limit. Please try again tomorrow, or use the demo car.";
  await bump(`upbytes:${ip}:${day()}`, bytes);
  await bump(`upbytes:all:${day()}`, bytes);
  return null;
}

/** Everything the seller may see. Ceiling, floor and margins never leave the server. */
export async function sellerView(id: string) {
  const sub = await get<Submission>("submissions", id);
  if (!sub) return null;
  const photos = await list<Photo>("photos", (p) => p.submissionId === id);
  const offer = sub.offerId ? await get<Offer>("offers", sub.offerId) : null;
  const turns = offer ? (await list<NegotiationTurn>("turns", (t) => t.offerId === offer.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [];
  const v = sub.valuation;
  const car = sub.inventoryId ? await get<InventoryCar>("inventory", sub.inventoryId) : null;
  return {
    id: sub.id,
    status: sub.status,
    aiMode: sub.aiMode ?? aiMode(),
    car: { year: sub.statedYear, make: sub.statedMake, model: sub.statedModel, trim: sub.vinData?.trim ?? sub.visionId?.likely_trim ?? null, miles: sub.statedMileage, zip: sub.zip, color: sub.visionId?.color ?? null },
    vin: sub.vinData,
    visionId: sub.visionId,
    idCheck: sub.idCheck,
    recalls: sub.recalls,
    history: sub.history,
    grade: sub.grade,
    gradeExplanation: sub.gradeExplanation,
    photos: photos.map((p) => ({ id: p.id, angle: p.angle, url: `/api/photos/${p.path}`, quality: p.quality ?? null, analyzed: !!p.analyzed })),
    findings: sub.findings.filter((f) => !f.mergedInto).map(({ id, photoId, panel, damageType, severity, size, confidence, bbox, description, verifyInPerson, reconLow, reconHigh, status, uncertainty }) => ({ id, photoId, panel, damageType, severity, size, confidence, bbox, description, verifyInPerson, reconLow, reconHigh, status: status ?? (verifyInPerson ? "needs_inspection" : "confirmed"), uncertainty: uncertainty ?? null })),
    coverage: sub.coverage ?? null,
    inspectionItems: v?.inspectionItems ?? [],
    unseenAllowance: v?.unseenAllowance ?? 0,
    compsMeta: v?.compsMeta ?? null,
    assumptions: publishedAssumptions(),
    flags: (sub.flags ?? []).map((f) => f.findingId),
    fixture: sub.fixture ?? null,
    photoPath: sub.photoPath ?? "full",
    hasEmail: !!sub.contactEmail,
    breakdown: v ? sellerBreakdown(v) : null,
    comps: v ? v.comps.map(({ source, url, year, make, model, trim, miles, listPrice, adjustedPrice, distanceMi, daysOnMarket, isSample, priceType, observedAt, match }) => ({ source, url, year, make, model, trim, miles, listPrice, adjustedPrice, distanceMi, daysOnMarket, isSample, priceType: priceType ?? "asking", observedAt: observedAt ?? null, match: match ?? "exact" })) : [],
    reviewReasons: v?.status === "needs_review" ? v.reviewReasons : [],
    explanation: sub.explanation,
    offer: offer ? { id: offer.id, amount: offer.amount, initialAmount: offer.initialAmount, status: offer.status, round: offer.round, expiresAt: offer.expiresAt, acceptedAmount: offer.acceptedAmount } : null,
    turns: turns.map((t) => ({ id: t.id, role: t.role, message: t.message, createdAt: t.createdAt })),
    inventoryId: sub.inventoryId,
    listingStatus: car?.status ?? null,
    isDemo: sub.isDemo,
  };
}
export type SellerView = NonNullable<Awaited<ReturnType<typeof sellerView>>>;
