// AI-generated "model preview" art for approved listings. One studio-style illustration per car,
// generated once on approval, stored with its prompt, model and source references, and shown only
// after a team member approves it. Always labeled as an illustration and kept apart from real photos.
//
// Providers, in order:
// 1. Cloudflare Workers AI, FLUX.1 [schnell] (free plan: 10,000 neurons/day, fails instead of billing).
//    Text prompt only: no photos are ever sent to this provider.
// 2. Gemini image models (needs a paid tier on the API key; the free tier has no image quota).
import { gemini } from "./ai/client";
import { get, list, readPhoto, saveAsset, update } from "./store";
import type { ArtRecord, InventoryCar, Photo, Submission } from "./types";

// Gemini image models the key lists (checked with scripts/probe-image-models.mjs), cheapest first.
export const ART_MODELS = process.env.GEMINI_IMAGE_MODEL ? [process.env.GEMINI_IMAGE_MODEL] : ["gemini-3.1-flash-lite-image", "gemini-2.5-flash-image", "gemini-3.1-flash-image"];
export const CF_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const cfConfigured = () => !!(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
export const artProviderLabel = () => (cfConfigured() ? `cloudflare:${CF_MODEL}` : process.env.GEMINI_API_KEY ? ART_MODELS[0] : "none");
export const ART_MODEL = ART_MODELS[0];
const REFERENCE_ANGLES = ["front_left", "front_right", "front", "left", "right"];

export function artPrompt(car: Pick<InventoryCar, "year" | "make" | "model" | "trim" | "color" | "body">, withReference: boolean) {
  const what = [car.year, car.make, car.model, car.trim].filter(Boolean).join(" ");
  return [
    `Studio product photograph of a ${what}${car.color ? ` in ${car.color}` : ""}${car.body ? ` (${car.body})` : ""}.`,
    "Front three-quarter view: the car is turned about 45 degrees to the camera so the front and the whole driver's side are visible, whole car in frame, camera at headlight height. Not a straight-on front view.",
    "Plain light-grey seamless studio background, soft even studio lighting, gentle floor shadow.",
    "Correct generation, body style, trim details, wheels and paint color for that exact model year. No people, no text, no license plate characters, no watermark.",
    withReference ? "Use the reference photo only to match this car's body style, trim, wheels and color." : "",
  ].filter(Boolean).join(" ");
}

/** Which real photo may be sent as a visual reference (Gemini only). Seller photos are never sent. */
async function referenceFor(car: InventoryCar): Promise<{ photo: Photo; url: string } | null> {
  if (!car.submissionId) return null;
  const sub = await get<Submission>("submissions", car.submissionId);
  if (!sub?.fixture) return null; // only team-approved sample cars
  const photos = await list<Photo>("photos", (p) => p.submissionId === sub.id);
  const photo = REFERENCE_ANGLES.map((a) => photos.find((p) => p.angle === a)).find(Boolean);
  return photo ? { photo, url: `/api/photos/${photo.path}` } : null;
}

function record(patch: Partial<ArtRecord>, prev?: ArtRecord | null): ArtRecord {
  const now = new Date().toISOString();
  return { status: "queued", review: "pending", url: null, prompt: "", model: artProviderLabel(), sourceRefs: [], error: null, attempts: 0, createdAt: prev?.createdAt ?? now, ...prev, ...patch, updatedAt: now };
}

/** Marks the car's art as queued (the caller runs generateArt after the response). */
export async function queueArt(carId: string) {
  const car = await get<InventoryCar>("inventory", carId);
  if (!car) return null;
  if (car.art && ["ready", "generating"].includes(car.art.status)) return car.art; // generate once; reuse
  const art = record({ status: "queued", review: "pending", error: null, model: artProviderLabel() }, car.art);
  await update<InventoryCar>("inventory", carId, { art });
  return art;
}

type Image = { bytes: Buffer; mime: string; model: string };
type ProviderError = Error & { status?: number };
const quotaLike = (e: unknown) => { const st = (e as ProviderError).status; return st === 429 || st === 403 || st === 404 || /quota|billing|limit|neuron/i.test(String((e as Error).message)); };

/** Cloudflare Workers AI REST call. Returns a JPEG (base64 in the JSON response). */
async function cloudflareImage(prompt: string): Promise<Image> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${CF_MODEL}`;
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 8 }),
    signal: AbortSignal.timeout(60_000),
  });
  const type = r.headers.get("content-type") ?? "";
  if (r.ok && type.startsWith("image/")) return { bytes: Buffer.from(await r.arrayBuffer()), mime: type, model: `cloudflare:${CF_MODEL}` };
  const j = (await r.json().catch(() => null)) as { result?: { image?: string }; image?: string; errors?: { message?: string }[] } | null;
  const b64 = j?.result?.image ?? j?.image;
  if (r.ok && b64) return { bytes: Buffer.from(b64, "base64"), mime: "image/jpeg", model: `cloudflare:${CF_MODEL}` };
  throw Object.assign(new Error(`Cloudflare Workers AI ${r.status}: ${j?.errors?.map((e) => e.message).join("; ") || "no image returned"}`), { status: r.status });
}

/** Gemini image models, cheapest first; quota/availability errors move on to the next one. */
async function geminiImage(prompt: string, ref: { photo: Photo } | null): Promise<Image> {
  const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [{ text: prompt }];
  if (ref) {
    const bytes = await readPhoto(ref.photo.path);
    if (bytes) parts.push({ inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } });
  }
  let lastErr: unknown = null;
  for (const model of ART_MODELS) {
    try {
      const r = await gemini().models.generateContent({ model, contents: [{ role: "user", parts }], config: { responseModalities: ["IMAGE", "TEXT"], httpOptions: { timeout: 60_000 } } });
      const img = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (img?.data) return { bytes: Buffer.from(img.data, "base64"), mime: img.mimeType ?? "image/png", model };
      lastErr = Object.assign(new Error(`${model} returned no image.`), { status: 0 });
    } catch (e) {
      lastErr = e;
      if (!quotaLike(e)) break; // a real failure, not a quota/availability problem
    }
  }
  throw lastErr ?? new Error("The image model returned no image.");
}

export async function generateArt(carId: string, opts: { force?: boolean } = {}) {
  const car = await get<InventoryCar>("inventory", carId);
  if (!car) return null;
  if (car.art?.status === "ready" && !opts.force) return car.art;
  const useCf = cfConfigured();
  const ref = useCf ? null : await referenceFor(car); // Cloudflare gets text only
  const prompt = artPrompt(car, !!ref);
  await update<InventoryCar>("inventory", carId, { art: record({ status: "generating", prompt, sourceRefs: ref ? [ref.url] : [], attempts: (car.art?.attempts ?? 0) + 1, model: artProviderLabel() }, car.art) });
  const set = async (patch: Partial<ArtRecord>) => (await update<InventoryCar>("inventory", carId, { art: record(patch, (await get<InventoryCar>("inventory", carId))!.art) })).art;
  if (!useCf && !process.env.GEMINI_API_KEY) return set({ status: "blocked", error: "No image provider is configured." });

  const errors: string[] = [];
  let quotaOnly = true;
  const attempts: (() => Promise<Image>)[] = [];
  if (useCf) attempts.push(() => cloudflareImage(prompt));
  if (process.env.GEMINI_API_KEY) attempts.push(() => geminiImage(artPrompt(car, false), null)); // fallback, text only
  for (const attempt of attempts) {
    try {
      const img = await attempt();
      const ext = img.mime === "image/png" ? "png" : img.mime === "image/webp" ? "webp" : "jpg";
      const name = await saveAsset(`art_${carId}_${Date.now().toString(36)}`, img.bytes, ext);
      return set({ status: "ready", review: "pending", url: `/api/photos/${name}`, model: img.model, error: null });
    } catch (e) {
      errors.push(String((e as Error).message ?? e).slice(0, 160));
      if (!quotaLike(e)) quotaOnly = false;
    }
  }
  return set({
    status: quotaOnly ? "blocked" : "failed",
    error: quotaOnly
      ? `Blocked by the provider (quota or access): ${errors.join(" | ")}. ${useCf ? "Cloudflare's free daily allowance may be used up; it resets at 00:00 UTC." : "Gemini image models need a paid tier; add a free Cloudflare Workers AI token instead."}`
      : `Generation failed: ${errors.join(" | ")}`,
  });
}
