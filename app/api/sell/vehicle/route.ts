// VIN lookup for the sell form: NHTSA decode + whether we can price that model automatically.
import { supportStatus } from "@/lib/catalog";
import { decodeVin, isVin } from "@/lib/nhtsa";
import { fail, json } from "@/lib/server";

export async function GET(req: Request) {
  const vin = (new URL(req.url).searchParams.get("vin") ?? "").toUpperCase().replace(/\s/g, "");
  if (!isVin(vin)) return fail("A VIN has 17 letters and numbers (no I, O or Q).");
  try {
    const d = await decodeVin(vin);
    if (!d.ok || !d.make || !d.model) return json({ ok: false, message: "NHTSA couldn't decode that VIN. Check it, or pick the year, make and model below." });
    return json({ ok: true, year: d.modelYear, make: d.make, model: d.model, trim: d.trim, body: d.bodyClass, support: supportStatus(d.modelYear, d.make, d.model) });
  } catch {
    return json({ ok: false, unavailable: true, message: "The VIN lookup (NHTSA) isn't responding right now. Pick the year, make and model below instead; we'll keep your VIN." }, 200);
  }
}
