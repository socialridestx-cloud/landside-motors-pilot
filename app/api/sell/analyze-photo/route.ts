import { fail, json } from "@/lib/server";
import { analyzePhotos } from "@/lib/sell";

export const maxDuration = 60;

/** Analyze a batch of up to 4 photos in one AI call. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const ids: string[] = Array.isArray(b?.photoIds) ? b.photoIds.map(String) : b?.photoId ? [String(b.photoId)] : [];
  if (!b?.submissionId || !ids.length) return fail("Missing photos.");
  try {
    return json(await analyzePhotos(String(b.submissionId), ids));
  } catch (e) {
    return fail(e instanceof Error ? `We couldn't analyze these photos: ${e.message}` : "We couldn't analyze these photos.", 502);
  }
}
