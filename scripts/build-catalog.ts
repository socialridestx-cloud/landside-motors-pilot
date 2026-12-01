// Builds lib/catalog.json: the Year → Make → Model choices for the sell form.
// Source: NHTSA vPIC (GetModelsForMakeYear), limited to the models our pricing reference supports.
// Run: npx tsx scripts/build-catalog.ts
import { writeFileSync } from "node:fs";
import { REF } from "../lib/market";

const YEARS = Array.from({ length: 2027 - 2012 + 1 }, (_, i) => 2012 + i);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const want = Object.keys(REF).map((k) => { const [make, ...rest] = k.split(" "); return { make, model: rest.join(" "), key: k }; });
const makes = [...new Set(want.map((w) => w.make))];

async function models(make: string, year: number): Promise<string[]> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}?format=json`, { headers: { "User-Agent": "LandsideMotors-ClassDemo/0.1" } });
      const j = await r.json();
      return (j.Results ?? []).map((x: { Model_Name: string }) => x.Model_Name);
    } catch { await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1))); }
  }
  throw new Error(`vPIC failed for ${make} ${year}`);
}

// vPIC names that differ from our reference names, and how we show them.
const ALIAS: Record<string, string> = { "chevrolet silverado 1500": "silverado" };
const DISPLAY: Record<string, string> = { "honda cr-v": "CR-V", "mazda cx-30": "CX-30", "mazda cx-5": "CX-5", "mazda cx-50": "CX-50", "mazda cx-90": "CX-90", "ford f-150": "F-150", "bmw x3": "X3", "lexus rx": "RX", "ram 1500": "1500", "toyota rav4": "RAV4", "tesla model 3": "Model 3", "tesla model y": "Model Y", "chevrolet silverado 1500": "Silverado 1500" };
const MAKE_LABEL: Record<string, string> = { bmw: "BMW", ram: "Ram", "mercedes-benz": "Mercedes-Benz" };
const out: Record<string, Record<string, number[]>> = {};
const label: Record<string, string> = {};
const jobs = makes.flatMap((m) => YEARS.map((y) => [m, y] as const));
let i = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (i < jobs.length) {
    const [make, year] = jobs[i++];
    const names = await models(make, year);
    for (const w of want.filter((x) => x.make === make)) {
      // exact name, or vPIC's longer name for the same model ("RX 350" for RX, "Silverado 1500" etc.)
      const alias = ALIAS[w.key] ?? w.model;
      const hit = names.find((n) => norm(n) === norm(alias)) ?? names.find((n) => norm(n).startsWith(norm(alias)) && norm(alias).length >= 2);
      if (!hit) continue;
      const mk = MAKE_LABEL[make] ?? make.charAt(0).toUpperCase() + make.slice(1);
      (out[mk] ??= {});
      const display = DISPLAY[w.key] ?? w.model.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
      (out[mk][display] ??= []).push(year);
      label[`${mk}|${display}`] = w.key;
    }
  }
}));
const catalog = Object.keys(out).sort().map((make) => ({
  make,
  models: Object.keys(out[make]).sort().map((model) => ({ model, years: [...new Set(out[make][model])].sort((a, b) => a - b), ref: label[`${make}|${model}`] })),
}));
writeFileSync("lib/catalog.json", JSON.stringify({ source: "NHTSA vPIC GetModelsForMakeYear", built: new Date().toISOString().slice(0, 10), years: [YEARS[0], YEARS.at(-1)], makes: catalog }, null, 1));
console.log(catalog.map((m) => `${m.make}: ${m.models.map((x) => `${x.model} ${x.years[0]}–${x.years.at(-1)}`).join(", ")}`).join("\n"));
const missing = want.filter((w) => !catalog.some((m) => m.models.some((x) => x.ref === w.key)));
console.log("not found in vPIC:", missing.map((m) => m.key).join(", ") || "none");
