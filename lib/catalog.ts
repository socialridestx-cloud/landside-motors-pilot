// Supported vehicles for the sell form (Year → Make → Model). Built from NHTSA vPIC by
// scripts/build-catalog.ts and shipped with the app, so the form works even when vPIC is down.
import data from "./catalog.json";

export type CatalogModel = { model: string; years: number[]; ref: string };
export type CatalogMake = { make: string; models: CatalogModel[] };
export const CATALOG = data as { source: string; built: string; years: [number, number]; makes: CatalogMake[]; note?: string };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function catalogYears(): number[] {
  const [lo, hi] = CATALOG.years;
  return Array.from({ length: hi - lo + 1 }, (_, i) => hi - i);
}
export function makesFor(year: number | null): string[] {
  return CATALOG.makes.filter((m) => year == null || m.models.some((x) => x.years.includes(year))).map((m) => m.make);
}
export function modelsFor(year: number | null, make: string | null): string[] {
  const mk = CATALOG.makes.find((m) => norm(m.make) === norm(make));
  return mk ? mk.models.filter((x) => year == null || x.years.includes(year)).map((x) => x.model) : [];
}

/** Server-side check of what the seller picked. Never trusts the browser's own "supported" claim. */
export function supportStatus(year: number | null, make: string | null, model: string | null): "supported" | "unsupported" | "unknown_year" {
  const mk = CATALOG.makes.find((m) => norm(m.make) === norm(make));
  const md = mk?.models.find((x) => norm(x.model) === norm(model) || norm(`${mk.make} ${x.model}`) === norm(model));
  if (!md) return "unsupported";
  if (year == null) return "unknown_year";
  return md.years.includes(year) ? "supported" : "unsupported";
}
