// Removes every saved report and listing that used the owner's own car photos (the former CX-30
// sample set). Matches by sample-car tag, by demo CX-30 details, and by the exact image bytes
// (SHA-256 list in scripts/data/removed-photo-hashes.txt). Preview by default; --apply deletes.
//
// Local:      LM_STORE=files DATA_DIR=.data-pilot npx tsx scripts/remove-owner-car-photos.ts [--apply]
// Production: npx tsx --env-file=.data-pilot/.env.vercel scripts/remove-owner-car-photos.ts [--apply]
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import { del, deletePhoto, list, readPhoto, storeBackend } from "../lib/store";
import type { InventoryCar, NegotiationTurn, Offer, Photo, Submission } from "../lib/types";

const apply = process.argv.includes("--apply");
const hashes = new Set(readFileSync(new URL("./data/removed-photo-hashes.txt", import.meta.url), "utf8").split("\n").map((s) => s.trim()).filter(Boolean));
const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");

const [subs, photos, offers, turns, cars] = await Promise.all([
  list<Submission>("submissions"), list<Photo>("photos"), list<Offer>("offers"), list<NegotiationTurn>("turns"), list<InventoryCar>("inventory"),
]);
const bad = new Set<string>();
for (const s of subs) {
  const tagged = s.fixture === "cx30" || ((s.isDemo || s.statedYear === 2026) && /cx-?30/i.test(s.statedModel ?? ""));
  if (tagged) bad.add(s.id);
}
// Byte match: catches uploads of the same files through the normal photo route.
for (const p of photos) {
  if (bad.has(p.submissionId)) continue;
  const b = await readPhoto(p.path);
  if (b && hashes.has(sha(b))) bad.add(p.submissionId);
}
const badPhotos = photos.filter((p) => bad.has(p.submissionId));
const badOffers = offers.filter((o) => bad.has(o.submissionId));
const badTurns = turns.filter((t) => badOffers.some((o) => o.id === t.offerId));
const badCars = cars.filter((c) => c.submissionId && bad.has(c.submissionId));
console.log(`store: ${storeBackend()} · mode: ${apply ? "APPLY (deleting)" : "preview (nothing deleted)"}`);
console.log(`reports: ${bad.size} · photos: ${badPhotos.length} · offers: ${badOffers.length} · messages: ${badTurns.length} · listings: ${badCars.length}`);
for (const c of badCars) console.log(`  listing ${c.id}: ${c.year} ${c.make} ${c.model} (${c.status})${c.art?.url ? " + AI illustration" : ""}`);
if (!apply) { console.log("Run again with --apply to delete these."); process.exit(0); }

for (const c of badCars) {
  if (c.art?.url) await deletePhoto(c.art.url.split("/").pop()!);
  await del("inventory", c.id);
}
for (const p of badPhotos) { await deletePhoto(p.path); await del("photos", p.id); }
for (const t of badTurns) await del("turns", t.id);
for (const o of badOffers) await del("offers", o.id);
for (const id of bad) await del("submissions", id);
console.log("Deleted.");
