import { z } from "zod/v4";
import { checkLimits, fail, json, uploadAllowed } from "@/lib/server";
import { newId, put } from "@/lib/store";
import { aiMode } from "@/lib/ai/client";
import type { Submission } from "@/lib/types";

const Body = z.object({
  zip: z.string().regex(/^\d{5}$/, "Enter a 5-digit ZIP code"),
  year: z.number().int().min(1990).max(new Date().getFullYear() + 1).nullable(),
  photoPath: z.enum(["short", "full"]).default("short"),
  pilotCode: z.string().max(40).nullable().default(null),
  make: z.string().max(40).nullable(),
  model: z.string().max(60).nullable(),
  mileage: z.number().int().min(0).max(500000),
  vin: z.string().max(20).nullable(),
  email: z.string().email().max(120).nullable().default(null),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form and try again.");
  if (!uploadAllowed(parsed.data.pilotCode)) return fail("Uploading your own photos is off on the public demo. Try a sample car instead.", 403);
  const limit = await checkLimits(req, "submission");
  if (limit) return fail(limit, 429);
  const b = parsed.data;
  const sub: Submission = {
    id: newId("s_"), createdAt: new Date().toISOString(), status: "uploading", isDemo: false, contactEmail: b.email, zip: b.zip, // isDemo: only /api/sell/demo creates demo submissions
    statedYear: b.year, statedMake: b.make?.trim() || null, statedModel: b.model?.trim() || null, statedMileage: b.mileage,
    vin: b.vin?.toUpperCase().replace(/\s/g, "") || null, vinData: null, recalls: [], visionId: null, idCheck: null, history: null,
    findings: [], grade: null, gradeExplanation: null, valuation: null, explanation: null, offerId: null, inventoryId: null,
    aiMode: aiMode(), timings: {}, photoPath: b.photoPath, fixture: null, flags: [],
  };
  await put("submissions", sub);
  return json({ id: sub.id, aiMode: sub.aiMode });
}
