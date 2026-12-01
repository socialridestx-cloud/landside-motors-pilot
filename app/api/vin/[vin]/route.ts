import { decodeVin, recallsFor } from "@/lib/nhtsa";
import { sampleComps } from "@/lib/market";
import { fail, json } from "@/lib/server";

export async function GET(req: Request, ctx: { params: Promise<{ vin: string }> }) {
  const { vin } = await ctx.params;
  const miles = Number(new URL(req.url).searchParams.get("miles") || 0) || null;
  try {
    const d = await decodeVin(vin);
    if (!d.ok || !d.make || !d.model || !d.modelYear) return json({ decode: d, recalls: [], market: null });
    const recalls = await recallsFor(d.make, d.model, d.modelYear);
    const m = miles ?? Math.max(1, new Date().getFullYear() - d.modelYear) * 12500;
    const comps = sampleComps(d.make, d.model, d.modelYear, m, d.trim, "75201").map((c) => c.listPrice).sort((a, b) => a - b);
    return json({ decode: d, recalls, market: { low: comps[1], high: comps[comps.length - 2], miles: m, isSample: true } });
  } catch {
    return fail("NHTSA didn't respond. Please try again in a moment.", 502);
  }
}
