// NHTSA public APIs (free, no key). vPIC decodes VINs; the Recalls API is per make/model/model-year.
import type { Recall, VinData } from "./types";

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
export const isVin = (v: string | null | undefined) => !!v && VIN_RE.test(v.toUpperCase());

async function getJson(url: string, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "LandsideMotors-ClassDemo/0.1" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const v = (x: unknown) => (typeof x === "string" && x.trim() && x !== "Not Applicable" ? x.trim() : null);

export async function decodeVin(vin: string): Promise<VinData> {
  const clean = vin.toUpperCase().trim();
  if (!isVin(clean)) return { vin: clean, make: null, model: null, modelYear: null, trim: null, bodyClass: null, driveType: null, engine: null, fuelType: null, errorCode: "format", errorText: "A VIN has 17 letters and numbers (no I, O or Q).", ok: false };
  const j = await getJson(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${clean}?format=json`);
  const r = j?.Results?.[0] ?? {};
  // vPIC returns HTTP 200 even for bad VINs; ErrorCode "0" means clean decode.
  const codes = String(r.ErrorCode ?? "").split(",").map((s: string) => s.trim());
  const ok = codes.includes("0") || (!!v(r.Make) && !!v(r.Model) && !codes.some((c: string) => ["6", "7", "11"].includes(c)));
  const cyl = v(r.EngineCylinders);
  const disp = v(r.DisplacementL);
  const engine = [disp ? `${Number(disp).toFixed(1)}L` : null, cyl ? `${cyl}-cyl` : null, v(r.EngineConfiguration), v(r.FuelTypePrimary) === "Gasoline" ? null : v(r.FuelTypePrimary)]
    .filter(Boolean)
    .join(" ") || null;
  return {
    vin: clean,
    make: v(r.Make) ? titleCase(r.Make) : null,
    model: v(r.Model),
    modelYear: v(r.ModelYear) ? Number(r.ModelYear) : null,
    trim: v(r.Trim) ?? v(r.Series),
    bodyClass: v(r.BodyClass),
    driveType: v(r.DriveType),
    engine,
    fuelType: v(r.FuelTypePrimary),
    errorCode: v(r.ErrorCode),
    errorText: ok ? null : v(r.ErrorText),
    ok,
  };
}

export async function recallsFor(make: string, model: string, year: number): Promise<Recall[]> {
  const url = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${year}`;
  try {
    const j = await getJson(url);
    return (j?.results ?? []).slice(0, 12).map((x: Record<string, string>) => ({
      campaign: x.NHTSACampaignNumber,
      component: x.Component,
      summary: x.Summary,
      remedy: x.Remedy,
      reportDate: x.ReportReceivedDate,
    }));
  } catch {
    // A 400 means NHTSA has no such vehicle in its table, not "no recalls".
    return [];
  }
}

function titleCase(s: string) {
  const keep = ["BMW", "GMC", "MINI", "RAM", "FIAT"];
  return s
    .split(/\s+/)
    .map((w) => (keep.includes(w.toUpperCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
}
