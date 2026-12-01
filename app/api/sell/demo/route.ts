// Creates a team-approved sample car's submission entirely on the server, from photos shipped in
// /public/demo/<set>. Nothing from the visitor's device is uploaded. This is the only way to create
// a fixture submission, so a visitor can't label their own upload as a sample car.
import { z } from "zod/v4";
import { checkLimits, fail, json } from "@/lib/server";
import { newId, put, savePhoto } from "@/lib/store";
import { aiMode } from "@/lib/ai/client";
import { ANGLES, REQUIRED_ANGLES, type Photo, type Submission } from "@/lib/types";

const FIXTURES = ["rav4"] as const; // licensed photos only; never the owner's own cars
const Body = z.object({ set: z.enum(FIXTURES).default("rav4"), angles: z.array(z.enum(ANGLES.map((a) => a.id) as [string, ...string[]])).max(16).optional() });
type Manifest = { id: string; details: { zip: string; year: string; make: string; model: string; mileage: string }; photos: { angle: Photo["angle"]; file: string }[] };

/** Width/height from a baseline or progressive JPEG's SOF marker. */
function jpegSize(b: Buffer) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { w: 960, h: 1280 };
}

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return fail("Pick a sample car.");
  const limit = await checkLimits(req, "submission");
  if (limit) return fail(limit, 429);
  const base = new URL(`/demo/${body.data.set}/`, req.url);
  const man = (await (await fetch(new URL("manifest.json", base))).json()) as Manifest;
  const chosen = body.data.angles ? man.photos.filter((p) => body.data.angles!.includes(p.angle)) : man.photos;
  if (!chosen.length) return fail("None of those angles exist for this sample car.");
  const d = man.details;
  const full = REQUIRED_ANGLES.every((a) => chosen.some((p) => p.angle === a));
  const sub: Submission = {
    id: newId("s_"), createdAt: new Date().toISOString(), status: "uploading", isDemo: true, contactEmail: null, zip: d.zip,
    statedYear: Number(d.year) || null, statedMake: d.make || null, statedModel: d.model || null, statedMileage: Number(d.mileage),
    vin: null, vinData: null, recalls: [], visionId: null, idCheck: null, history: null,
    findings: [], grade: null, gradeExplanation: null, valuation: null, explanation: null, offerId: null, inventoryId: null,
    aiMode: aiMode(), timings: {}, photoPath: full ? "full" : "short", fixture: man.id, flags: [],
  };
  await put("submissions", sub);
  const photos = await Promise.all(chosen.map(async (p) => {
    const r = await fetch(new URL(p.file, base));
    if (!r.ok) throw new Error(`demo photo ${p.file} missing`);
    const bytes = Buffer.from(await r.arrayBuffer());
    const { w, h } = jpegSize(bytes);
    const id = newId("p_");
    const path = await savePhoto(id, bytes, "jpg");
    await put<Photo>("photos", { id, submissionId: sub.id, angle: p.angle, path, width: w, height: h });
    return { angle: p.angle, photoId: id };
  }));
  return json({ id: sub.id, aiMode: sub.aiMode, photos });
}
