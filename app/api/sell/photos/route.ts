import { z } from "zod/v4";
import { checkUploadBudget, fail, json, uploadAllowed } from "@/lib/server";
import { get, list, newId, put, savePhoto } from "@/lib/store";
import { ANGLES, type Photo, type Submission } from "@/lib/types";

const Body = z.object({
  submissionId: z.string(),
  angle: z.enum(ANGLES.map((a) => a.id) as [string, ...string[]]),
  dataUrl: z.string().startsWith("data:image/jpeg;base64,").max(1_600_000),
  width: z.number().int(),
  height: z.number().int(),
  pilotCode: z.string().max(40).nullable().default(null),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("That photo couldn't be read. Please try a JPEG or HEIC photo from your phone.");
  const b = parsed.data;
  if (!uploadAllowed(b.pilotCode)) return fail("Uploading your own photos is off on the public demo.", 403);
  const sub = await get<Submission>("submissions", b.submissionId);
  if (!sub || sub.status !== "uploading") return fail("This submission can't take more photos.", 409);
  const existing = await list<Photo>("photos", (p) => p.submissionId === b.submissionId);
  if (existing.length >= 20) return fail("That's enough photos for one car.", 409);
  const id = newId("p_");
  const bytes = Buffer.from(b.dataUrl.split(",")[1], "base64");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return fail("That file isn't a JPEG image.");
  const budget = await checkUploadBudget(req, bytes.length);
  if (budget) return fail(budget, 429);
  const path = await savePhoto(id, bytes, "jpg");
  const photo: Photo = { id, submissionId: b.submissionId, angle: b.angle as Photo["angle"], path, width: b.width, height: b.height };
  await put("photos", photo);
  return json({ photoId: id, url: `/api/photos/${path}` });
}
