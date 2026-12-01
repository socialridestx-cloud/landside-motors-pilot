# Pilot handoff (2026-11-30)

> **Owner rule (2026-11-30): never use photos of the owner's real cars on the website.** The former CX-30 sample set (the owner's car) was removed from the code. Live data made from it is removed with `scripts/remove-owner-car-photos.ts`. The only sample car is the licensed RAV4. Results below that mention the CX-30 were measured before the removal.

Branch: `pilot-photo-evidence` · Preview: a Vercel preview deployment (team login required; AI offline there, see blockers) · Production is unchanged.

## Shipped
- **Seller intake:** optional VIN lookup with confirm; Year → Make → Model selectors from an NHTSA-built catalog of the 37 models pricing supports (dependent resets, "Not sure", "My car isn't listed" → manual review); ZIP and mileage kept; email moved to after the result.
- **Photos:** one multi-select "Choose photos" picker with no forced capture; "Take photos" explains first, then opens the camera only on "Open camera"; denial or cancel falls back to the picker; tracks stop on exit. Preview, assign views, remove or replace photos. Nothing leaves the device before "Analyze photos". The quick path (front corner + opposite rear corner + optional close-up) is the default; the 8-angle walkaround is optional.
- **Privacy:** the notice at Analyze matches the Gemini free-tier terms (effective 2026-03-23). The public site uses team-approved sample cars; own uploads need `PILOT_CODE` or `ALLOW_UPLOADS=1`. Photos expire after 7 days, the delete button works, and seller details stay off listings.
- **Traceable estimate:** the result answers (1) the offer, (2) what changed it, with each repair linked to its photo, panel and repair range, and (3) what still needs checking: unseen sides, uncertain findings, mechanical, VIN recalls.
  - Findings are validated against the submitted photo IDs, and boxes use Gemini's native format. Low-confidence findings and unreadable photos become "Needs inspection" (not priced); an unseen side is never called clear.
  - Sellers can flag a finding they disagree with.
  - The breakdown publishes the pricing assumptions and comp metadata (source, date, radius, exact vs. broadened, asking prices, removed duplicates and stale listings). Sample data is labeled everywhere, including negotiation, which is validated.
  - Mismatched make/model, mixed-vehicle photo sets and all-unreadable photos go to a person.
- **Buyer:**
  - Homepage: one photo, one headline, two actions.
  - Inventory: search, make and price filters, with the rest behind "More filters".
  - Listing page: vehicle, price, photos and condition first.
  - Gallery: an 8-angle walkaround for any seller car with all 8 outside photos (drag, swipe, buttons, keys; no live listing has one since the Mazda sample was removed); Exterior, Interior and Condition tabs; full-size lightbox (arrows, swipe, zoom, Escape, focus return); each finding opens its exact photo.
  - Simulated reserve.
  - Starter cars: no inspection claims and no "below market" claim; photo mismatches flagged (Kicks and CX-30 show placeholders).
- **Approval and AI art:** every accepted car (demo included) waits for team approval. Approval queues one studio illustration, recording prompt, model, source refs, status and review. The admin can approve, reject or regenerate it. It is labeled "AI-generated illustration" and kept apart from real photos.
- **Fixture:** damaged 2017 RAV4 (CC BY 2.0, Greg Gjerdingen; plate blurred; metadata stripped).

## Evidence
- `npm run lint` clean · `npx tsc --noEmit` clean · `npx vitest run` **47/47** · `next build` passes.
- `scripts/acceptance.mjs`, local, real Gemini path:
  - RAV4: **18/18**. Estimate in 6.1 s; $17,000 counter → +$300 within limits; private until approved; a signed-out buyer sees the photos and findings.
  - Mazda: **17/17** (before the Mazda sample was removed).
- Keyboard gallery checked in the browser. Phone width (375 px) has no horizontal scroll.
- Evaluation (`docs/pilot/eval-results.md`), 15 labeled cases:
  - 0 false findings.
  - 12 damage items: 2 missed, both in the blurred set, which went to manual review instead of being called clear.
  - Coverage gaps reported in 9 cases; wrong-car cases flagged 2/2.
  - 15/15 adjustments traceable; median 6.2 s.
  - Short vs. full on the clean CX-30: both 0 false; 2 photos covered all four sides (5.0 s vs 6.5 s). Evidence is thin (2 cars).
- Before/after, seller flow:
  - Required photos 8 → 2.
  - Typed fields 5 → 2 (ZIP, mileage) plus 3 picks.
  - Taps ~11 desktop / ~27 phone → ~7 (sample car: Sell, sample, Analyze).
  - Time to result 9.4 s → 6–8 s.
  - Phone camera is no longer forced.
- **Not verified:** Safari/iPhone camera on a real device, signed-out preview (Vercel protection), real-model run on the preview.

## Blockers needing a team decision
1. **AI art works on a free provider (verified 2026-11-30).** Gemini image models have no free quota, so approval now generates the illustration with Cloudflare Workers AI (FLUX.1 [schnell]) on the free plan: 10,000 neurons/day; requests fail instead of billing; Cloudflare doesn't train on or keep the data. Only a text prompt is sent, never photos. Verified locally on the demo Mazda (since removed) and on production on the RAV4: approve car → image generated and saved (1024×1024 JPEG) → hidden from buyers until the team approved it → signed-out buyer opens it full size, labeled "AI-generated illustration", with all 9 actual photos still first. For the live site, add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` to Vercel yourself (e.g. `grep CLOUDFLARE_API_TOKEN .env.local | cut -d= -f2- | tr -d '"' | npx vercel env add CLOUDFLARE_API_TOKEN production`, and the same for the account ID and for preview).
2. **Paid tier vs. sample-car-only public demo** for real seller photos, under the free-tier terms. The alternative is a pilot code with tester consent.
3. **Preview env vars** (run these yourself; I don't handle keys):
   - `grep GEMINI_API_KEY .env.local | cut -d= -f2- | tr -d '"' | npx vercel env add GEMINI_API_KEY preview`
   - set `ADMIN_PASSCODE` for preview the same way
   - turn off or bypass Vercel Deployment Protection to test the preview signed out
4. **Approve the RAV4 fixture** (license and content) and confirm the evaluation truth labels.
5. **Release to production (owner):** for a first release from `~/landside-motors` on `pilot-photo-evidence`, run `bash scripts/release-classroom.sh`. For later code-only releases, run `npx vercel deploy --prod --yes`. It deploys with `--prod`, reloads the starter cars, and creates the RAV4 and CX-30 demo listings. Then in `/admin`, approve both cars, wait about 30 seconds, review each illustration, and approve it. Ask the assistant to verify signed out. The full record is in `docs/pilot/verification.md`.

## Launch materials (added)
- `docs/pilot/pilot-kit.md`: recruiting, consent script, 5 tasks, measures and a data sheet. **No pilot results exist yet**; report completed sessions only.
- `docs/launch/run-of-show.md`: 5:00 plan (4:00 walkthrough + 1:00 questions), fallbacks and likely questions.
- `docs/launch/Landside-Motors-slides.pdf` (3 static 16:9 slides, clickable public link; source `slides.html`). Slide 3 has a marked placeholder for pilot results.
- `docs/launch/Landside-Motors-report-draft.pdf` (source `report-draft.html`): 12 pt, double-spaced, 1" margins; body is 3 of the 5 allowed pages. Marked placeholders: pilot results, AI-use disclosure check, and one contribution statement per member (to be written by each member).
- Listing fixes found while capturing screenshots: a large lead photo for seller cars without a walkaround, and a note that the price assumes the listed repairs are done before delivery.

## Still open
- Run the pilot and fill in the placeholders (slide 3, report §3).
- More evaluation vehicles toward about 30 cases; team verification of truth labels and repair-cost ranges.
- Safari/iPhone camera check on a real device; signed-out preview check after the protection decision.
- Door or interior hotspot: skipped (no interior or open-door photos exist).
