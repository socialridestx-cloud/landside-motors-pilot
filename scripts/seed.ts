// Seeds the starter inventory: Landside fleet models with licensed Wikimedia Commons model photos.
// Run: npx tsx scripts/seed.ts   (idempotent: replaces previous seed cars, keeps seller cars)
import { list, put, newId } from "../lib/store";
import { sampleComps } from "../lib/market";
import { recallsFor } from "../lib/nhtsa";
import type { InventoryCar } from "../lib/types";

// Licensed representative photos. `match` records how well the photo matches the listing:
// exact = same year, model and trim; trim = same year and model, different trim (shown with a note);
// none = different model year, so the listing shows a neutral placeholder instead.
const CREDITS: Record<string, { by: string; license: string; url: string; shows: string; match: "exact" | "trim" | "none" }> = {
  "mazda-cx-90": { by: "Ethan Llamas", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Mazda_CX-90_KK_3.3_eSkyactiv-G_AWD_HEV_Turbo_Exclusive_Deep_Crystal_Blue.jpg", shows: "a CX-90 3.3 Turbo Exclusive hybrid (different trim)", match: "trim" },
  "kia-sorento": { by: "Kevauto", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:2024_Kia_Sorento_X-Line_SX_Prestige_(facelift),_front_12.20.24.jpg", shows: "a 2024 Sorento X-Line SX Prestige (different trim)", match: "trim" },
  "nissan-pathfinder": { by: "Elise240SX", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:2022_Nissan_Pathfinder_SV_in_Super_Black,_Front_Left,_03-22-2022.jpg", shows: "a 2022 Pathfinder SV in Super Black", match: "exact" },
  "mazda-cx-30": { by: "Kevauto", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:2020_Mazda_CX-30_AWD,_front_1.23.20.jpg", shows: "a 2020 CX-30", match: "none" },
  "nissan-kicks": { by: "Bull-Doser", license: "Public domain", url: "https://commons.wikimedia.org/wiki/File:2027_Nissan_Kicks_au_grand_week-end_auto_Saint-Hyacinthe_2026.jpg", shows: "a 2027 Kicks", match: "none" },
};

const SEED = [
  { photo: "mazda-cx-90", year: 2024, make: "Mazda", model: "CX-90", trim: "3.3 Turbo Select", body: "Sport Utility Vehicle (SUV)", miles: 21400, color: "Deep crystal blue", drive: "AWD", engine: "3.3L turbo I-6 mild hybrid", grade: "A" as const, findings: [] },
  { photo: "kia-sorento", year: 2024, make: "Kia", model: "Sorento", trim: "LX", body: "Sport Utility Vehicle (SUV)", miles: 18900, color: "Silver", drive: "FWD", engine: "2.5L 4-cyl", grade: "B" as const,
    findings: [{ id: "sf1", panel: "rear_bumper", damageType: "scuff", severity: 2, description: "Light scuff on the rear bumper corner.", verifyInPerson: false, bbox: null, photoId: "" }] },
  { photo: "nissan-pathfinder", year: 2022, make: "Nissan", model: "Pathfinder", trim: "SV 2WD", body: "Sport Utility Vehicle (SUV)", miles: 46200, color: "Super black", drive: "FWD", engine: "3.5L V6", grade: "B" as const,
    findings: [{ id: "sf2", panel: "wheel_fr", damageType: "curb_rash", severity: 2, description: "Curb rash on the front-right wheel.", verifyInPerson: false, bbox: null, photoId: "" }] },
  { photo: "mazda-cx-30", year: 2021, make: "Mazda", model: "CX-30", trim: "Select AWD", body: "Sport Utility Vehicle (SUV)", miles: 38700, color: "Snowflake white", drive: "AWD", engine: "2.5L 4-cyl", grade: "A" as const, findings: [] },
  { photo: "nissan-kicks", year: 2025, make: "Nissan", model: "Kicks", trim: "SV", body: "Sport Utility Vehicle (SUV)", miles: 9100, color: "Black", drive: "FWD", engine: "2.0L 4-cyl", grade: "A" as const, findings: [] },
];

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

async function main() {
  const existing = await list<InventoryCar>("inventory", (c) => c.source === "seed");
  for (const c of existing) await put("inventory", { ...c, status: "sold" as const }); // retire old seed rows
  let t = Date.now() - 86400_000 * 6;
  for (const s of SEED) {
    const comps = sampleComps(s.make, s.model, s.year, s.miles, s.trim, "75235").map((c) => ({ ...c, adjustedPrice: c.listPrice + Math.round((c.miles - s.miles) * 0.1) }));
    const mkt = median(comps.map((c) => c.adjustedPrice));
    const price = Math.round(mkt / 100) * 100 - 5;
    const recalls = await recallsFor(s.make, s.model, s.year).catch(() => []);
    const cr = CREDITS[s.photo];
    const photos = cr.match === "none" ? [] : [{ url: `/seed/${s.photo}.webp`, angle: "front_left", credit: cr.by, creditUrl: cr.url, license: cr.license, kind: "representative" as const }];
    const mediaNote = cr.match === "none" ? `Photo removed: the licensed photo we had shows ${cr.shows}, not a ${s.year}. No verified photo of this model year yet.` : cr.match === "trim" ? `Representative photo shows ${cr.shows}.` : null;
    const car: InventoryCar = {
      id: newId("c_"), submissionId: null, source: "seed", vin: null, year: s.year, make: s.make, model: s.model, trim: s.trim, body: s.body,
      miles: s.miles, color: s.color, drive: s.drive, engine: s.engine, price, cost: null, grade: s.grade,
      photos, mediaNote, sampleCondition: true, art: null,
      spin: [], findings: s.findings, findingPhotos: {}, recalls, comps, marketMedian: mkt, status: "available", photoIsModel: true,
      highlights: [`Sample condition grade ${s.grade} (demo data, no inspection)`, recalls.length ? `${recalls.length} model-year recall${recalls.length > 1 ? "s" : ""} to check by VIN` : "No model-year recalls found"],
      createdAt: new Date((t += 3600_000 * 20)).toISOString(),
    };
    await put("inventory", car);
    console.log(`${s.year} ${s.make} ${s.model}: market ${mkt}, price ${price}, recalls ${recalls.length}`);
  }
}
main();
