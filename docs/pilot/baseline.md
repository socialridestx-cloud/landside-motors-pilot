# Baseline audit (before the pilot changes)

Measured 2026-11-30 on `main` (commit 700cbd4), running locally with a separate file store
(`LM_STORE=files`), same code as https://landside-motors.vercel.app.

## Seller journey: home → offer

| Metric | Baseline |
|---|---|
| Taps (minimum, own photos, desktop) | 11: Get an offer, Next, 8 photo slots, Analyze |
| Taps on a phone | ~27: each of the 8 slots opens the camera (open, shutter, confirm) |
| Typed fields | 5 (ZIP, mileage, year, make, model) or 3 with a VIN; optional email asked up front |
| Required photos | 8 (all four corners and sides) |
| Time to result (demo car, click Analyze → offer page) | 9.4 s locally: demo setup 0.4 s, AI analysis 3.1 s, finalize 5.9 s (8.1 s on the live site) |
| Photo inputs | 16 separate `<input type=file capture="environment">` — the capture attribute forces the camera on phones, so gallery photos can't be used |
| Multi-select | No. One file per slot |
| Remove / reassign a photo | No. Only re-pick the same slot |

Dead ends and friction:
- On iPhone/Android, `capture="environment"` opens the camera directly; a seller with photos already in the gallery cannot use them.
- Year, make and model are free-text: typos ("Toyta") flow into pricing and fall back to a generic $30k reference.
- VIN is typed but not looked up until after the photos; no confirmation of decoded fields.
- Unsupported models silently get a generic sample price instead of a review path.
- A `needs_review` result gives the seller no next action.
- Panels not shown in any photo are not reported; the report reads "No damage found".

## Buyer journey: home → listing

| Metric | Baseline |
|---|---|
| Taps to a listing | 2 (Browse inventory, car tile) |
| Listings with an image sequence | 0 of 5 live listings (all 5 are single representative model photos). Only cars bought through the sell flow get the 8-photo sequence |
| Full-size gallery / lightbox | None. No keyboard, swipe or zoom gallery |
| Findings linked to photos | Only for seller cars; starter cars list text findings |
| Filters | 7 controls shown at once |

## Claims and labels found
- Homepage: autoplay video hero, "Every scratch, too", competitor comparison table, "AI (Claude)" — the deployed provider is Google Gemini (vision `gemini-3.5-flash-lite`, text `gemini-3.1-flash-lite`).
- Starter cars: "inspected by our team in person" and "Condition grade (inspected in person)" — not true.
- Buy box: "$X below the typical price of similar listings" computed from sample comps.
- 2025 Nissan Kicks listing uses a photo of a 2027 Kicks.
- Recalls are model-year level; the copy says "we confirm open recalls by VIN before delivery" (no such step exists).

## Infrastructure
- Production env: `GEMINI_API_KEY`, `ADMIN_PASSCODE`, Upstash `KV_*`. Preview env: only `KV_*` (shared with production, no AI key, no passcode).
- Gemini terms (effective 2026-03-23): unpaid-tier content is used to improve Google products, may be read by human reviewers, and "Do not submit sensitive, confidential, or personal information to the Unpaid Services."
- Image generation: all Gemini image models return HTTP 429 "exceeded your current quota, check your plan and billing" on this key (free tier).
