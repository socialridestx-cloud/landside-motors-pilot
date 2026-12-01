// AI-generated "model preview" art for approved listings. One studio-style illustration per car,
// generated once on approval, stored with its prompt, model and source references, and shown only
// after a team member approves it. Always labeled as an illustration and kept apart from real photos.
import { gemini } from "./ai/client";
import { get, list, readPhoto, saveAsset, update } from "./store";
import type { ArtRecord, InventoryCar, Photo, Submission } from "./types";

// Image models the key lists (checked with scripts/probe-image-models.mjs), cheapest first.
export const ART_MODELS = process.env.GEMINI_IMAGE_MODEL ? [process.env.GEMINI_IMAGE_MODEL] : ["gemini-3.1-flash-lite-image", "gemini-2.5-flash-image", "gemini-3.1-flash-image"];
export const ART_MODEL = ART_MODELS[0];
const REFERENCE_ANGLES = ["front_left", "front_right", "front", "left", "right"];

export function artPrompt(car: Pick<InventoryCar, "year" | "make" | "model" | "trim" | "color" | "body">, withReference: boolean) {
  const what = [car.year, car.make, car.model, car.trim].filter(Boolean).join(" ");
  return [
    `Studio product photograph of a ${what}${car.color ? ` in ${car.color}` : ""}${car.body ? ` (${car.body})` : ""}.`,
    "Front three-quarter view from the front-left corner, whole car in frame, camera at headlight height.",
    "Plain light-grey seamless studio background, soft even studio lighting, gentle floor shadow.",
    "Correct generation, body style, trim details, wheels and paint color for that exact model year. No people, no text, no license plate characters, no watermark.",
    withReference ? "Use the reference photo only to match this car's body style, trim, wheels and color." : "",
  ].filter(Boolean).join(" ");
}

/** Which real photo may be sent as a visual reference. Seller photos are never sent to the image model. */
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
  return { status: "queued", review: "pending", url: null, prompt: "", model: ART_MODEL, sourceRefs: [], error: null, attempts: 0, createdAt: prev?.createdAt ?? now, ...prev, ...patch, updatedAt: now };
}

/** Marks the car's art as queued (the caller runs generateArt after the response). */
export async function queueArt(carId: string) {
  const car = await get<InventoryCar>("inventory", carId);
  if (!car) return null;
  if (car.art && ["ready", "generating"].includes(car.art.status)) return car.art; // generate once; reuse
  const art = record({ status: "queued", review: "pending", error: null }, car.art);
  await update<InventoryCar>("inventory", carId, { art });
  return art;
}

export async function generateArt(carId: string, opts: { force?: boolean } = {}) {
  const car = await get<InventoryCar>("inventory", carId);
  if (!car) return null;
  if (car.art?.status === "ready" && !opts.force) return car.art;
  const ref = await referenceFor(car);
  const prompt = artPrompt(car, !!ref);
  await update<InventoryCar>("inventory", carId, { art: record({ status: "generating", prompt, sourceRefs: ref ? [ref.url] : [], attempts: (car.art?.attempts ?? 0) + 1 }, car.art) });
  if (!process.env.GEMINI_API_KEY) {
    return update<InventoryCar>("inventory", carId, { art: record({ status: "blocked", error: "No image provider is configured." }, (await get<InventoryCar>("inventory", carId))!.art) }).then((c) => c.art);
  }
  try {
    const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [{ text: prompt }];
    if (ref) {
      const bytes = await readPhoto(ref.photo.path);
      if (bytes) parts.push({ inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } });
    }
    // Try each image model in turn (cheapest first); quota/billing errors move on to the next one.
    let img: { data?: string; mimeType?: string } | undefined;
    let used = ART_MODELS[0];
    let lastErr: unknown = null;
    for (const model of ART_MODELS) {
      try {
        const r = await gemini().models.generateContent({ model, contents: [{ role: "user", parts }], config: { responseModalities: ["IMAGE", "TEXT"], httpOptions: { timeout: 60_000 } } });
        img = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
        used = model;
        if (img?.data) break;
        lastErr = Object.assign(new Error(`${model} returned no image.`), { status: 0 });
      } catch (e) {
        lastErr = e;
        const st = (e as { status?: number }).status;
        if (!(st === 429 || st === 403 || st === 404)) break; // a real failure, not a quota/availability problem
      }
    }
    if (!img?.data) throw lastErr ?? new Error("The image model returned no image.");
    const ext = img.mimeType === "image/png" ? "png" : img.mimeType === "image/webp" ? "webp" : "jpg";
    const name = await saveAsset(`art_${carId}_${Date.now().toString(36)}`, Buffer.from(img.data, "base64"), ext);
    const cur = (await get<InventoryCar>("inventory", carId))!;
    return (await update<InventoryCar>("inventory", carId, { art: record({ status: "ready", review: "pending", url: `/api/photos/${name}`, model: used, error: null }, cur.art) })).art;
  } catch (e) {
    const status = (e as { status?: number }).status;
    const msg = String((e as Error).message ?? e);
    const blocked = status === 429 || status === 403 || /quota|billing|permission/i.test(msg);
    const cur = (await get<InventoryCar>("inventory", carId))!;
    return (await update<InventoryCar>("inventory", carId, {
      art: record({ status: blocked ? "blocked" : "failed", model: ART_MODELS.join(", "), error: blocked ? `Blocked by the provider: none of the Gemini image models (${ART_MODELS.join(", ")}) have quota on this key (HTTP ${status ?? "?"}: quota/billing). Image generation needs a paid tier, which is a team decision.` : `Generation failed: ${msg.slice(0, 200)}` }, cur.art),
    })).art;
  }
}
