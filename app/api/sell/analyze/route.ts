import { fail, json } from "@/lib/server";
import { analyzeAll } from "@/lib/sell";

export const maxDuration = 60;

/** Whole-car analysis in one AI call (identity + condition of every photo). */
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b?.submissionId) return fail("Missing submission.");
  try {
    return json(await analyzeAll(String(b.submissionId)));
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Analysis failed.", 502);
  }
}
