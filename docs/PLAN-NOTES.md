# Landside Motors: final project plan (work in progress)

Status as of 2026-11-28: research done, outline and key decisions settled. The full plan document is NOT written yet.
Next step: write the 14-section plan as a shareable page (HTML artifact), then start building.

## The assignment (from Canvas screenshots)
- Final project: a "pilot-ready" GenAI solution, built as a group project.
- Presentation rubric (30 pts):
  - Problem & business logic: 6
  - Clarity of solution & value: 6
  - Live demo: 8
  - Audience Q&A: 6
  - Format & time: 4
- Presentation constraints:
  - 5 minutes, including at least 1 minute of Q&A.
  - A live walkthrough is required.
  - Max 3 slides, PDF only, no animations, with a clickable product link in the PDF.
  - Runs on the classroom computer.
  - The link must work publicly without logging in. Test it in a signed-out browser.
- Report rubric (from the user's paste):
  - Problem: 6
  - Clarity: 10
  - Functionality: 10
  - Format: 4
- Report format:
  - Max 5 pages, double-spaced, 12-pt font, 1" margins.
  - Screenshots and diagrams don't count toward the limit.
  - The link, references, AI-use disclosure and contributions don't count either.
- The user said this project matters more than Lab 5, so go "bigger and cooler".
- It needs a NEW link, separate from socialridestx-cloud.github.io/landside. Use Landside only as inspiration.
- Inventory cars may use photos from the internet. Use licensed ones (Wikimedia, Unsplash, Pexels) with attribution, labeled "model photo".

## Product
AI car buy-and-sell platform, "Landside Motors" (demo; not a real dealership).
- Sell flow:
  1. Guided photos (16 angles).
  2. Year, mileage, ZIP, optional VIN.
  3. NHTSA vPIC VIN decode, plus a check of the vision ID against the decoded VIN.
  4. NHTSA recalls, labeled as model-year level.
  5. Vision condition JSON.
  6. Market comps.
  7. Deterministic pricing engine.
  8. Offer, then Accept / Decline / Counter. Counter opens a negotiation agent with guardrails enforced in code.
  9. Accept auto-creates the car in inventory.
- Buy flow:
  - Inventory ("Equipment") page with filters.
  - Car detail page:
    - photo-spin "360" from the seller's 8 perimeter photos (MVP)
    - 3D model with doors (V1)
    - condition pins and report
    - specs, recalls, comps
    - payment calculator
    - mock reserve
  - Public VIN check.
- Site-wide help agent: RAG over policies, the condition guide and TxDMV basics, plus inventory tool calls. Every answer cites its source.
- Admin: submissions, offers, transcripts, margin per deal, pricing_policy, manual add, basic analytics.

## Key design decisions
- The LLM never picks prices. The pricing engine is code. The negotiation number is decided by a code policy, and the LLM only writes the message.
- A validator checks that every $ amount in an LLM message is in the allowed set.
- Recon cost comes from a deterministic table keyed by (damage type, severity, panel). The LLM only classifies the damage.
- Stack:
  - Next.js on Vercel (new project, new URL), TypeScript end to end.
  - Anthropic TS SDK with Zod validation and structured outputs (`output_config.format`).
  - Supabase: Postgres, Storage (private bucket), pgvector + full-text hybrid retrieval.
  - API keys stay server-side only.
  - Per-IP rate limit and a daily spend cap.
  - Photos analyzed in parallel per-photo calls, which also drives the progress UI.
- Model: Claude Opus 5.5 (`claude-opus-5-5`, $4/$20 per 1M tokens). Cost and model choices:
  - Estimated ~$0.40–1.00 per sell submission.
  - Sonnet 5.5 ($2/$10) is a cost option. That's the team's decision.
  - Effort low/medium for chat.
  - Enable refusal fallbacks (`fallbacks: "default"`).
- Demo safety:
  - A "Use demo photos" button, since the classroom computer won't have our photos.
  - A pre-seeded demo car.
  - A replay of the last analysis if the API fails.
  - Test in incognito.

## Pricing worked example (2021 RAV4 XLE AWD, 42k mi)
- Comps:
  - List prices: $27,900 / 28,500 / 26,995 / 27,450 / 29,200.
  - Mileage adjustment: $0.10/mi.
  - Adjusted median: $27,800 (P25–P75: $27,650–27,895).
- Expected sale: −4% list-to-sale gives $26,688.
- Recon: $1,248. Findings mids $665 × 1.2 contingency, + $450 base.
- Holding: $660 (30 days × $22).
- Fees: $400.
- Margins: target 8% = $2,135; minimum 4% = $1,068.
- Offer: $22,245, rounded to **$22,200**.
- Ceiling: **$23,300**.
- Floor: 72% of expected sale = $19,215. Below the floor means manual review, not an instant offer.
- Negotiation rules:
  - Step per turn = min(40% of remaining room, $400).
  - Accept when the seller's ask ≤ ceiling and within $250 of our current offer.
  - Max 4 rounds.
- Example run:
  1. Seller asks $24,500 → we counter $22,600.
  2. Seller asks $23,800 → we counter $22,850.
  3. Seller asks $23,000 → we accept $23,000 (margin $1,380, 5.2%).

## Research findings (with sources)
- MarketCheck Price API, US used cars, per call (public pages, may be outdated — check the developer portal):
  - Base: $0.07
  - Premium (with ~1,000 comps): $0.09
  - Premium Plus (NeoVIN): $0.13
  - https://marketcheck.com/apis/pricing
  - https://docs.marketcheck.com/docs/api/cars/market-insights/marketcheck-price
- VinAudit history (NMVTIS) and Market Value APIs: price not public, contact sales. Fallback is a clearly labeled sample dataset.
  - https://data.vinaudit.com/pricing
- KBB Instant Cash Offer:
  - Valid 7 days.
  - Redeemed at a participating dealer, pending inspection.
  - The offer can drop if the inspection differs from what the seller entered.
  - https://www.kbb.com/faq/ico/
- CarMax offers reportedly valid 7 days.
- Trade-in vs. private-party gap, Edmunds 2025 Civic example: $22,276 vs. $23,151 (~$875, ~4%).
  - https://abcnews.go.com/Business/wireStory/edmunds-trade-sell-car-best-surprise-110020848
- TxDMV:
  - Buying or selling page: https://www.txdmv.gov/motorists/buying-or-selling-a-vehicle
  - Form 130-U: https://www.txdmv.gov/forms/application-texas-title-andor-registration-form-130-u
  - Vehicle Transfer Notification (VTR-346): file within 30 days.
- NHTSA:
  - Recalls API is free with no key: api.nhtsa.gov/recalls/recallsByVehicle?make=&model=&modelYear=
  - vPIC: vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/{VIN}?format=json
  - It returns 200 even for an invalid VIN, so check the error fields.
- CarDD damage dataset (4,000 images, 6 classes): restrictive license, research use requires consent. Prefer our own labeled photos for eval.
  - https://cardd-ustc.github.io

## Plan outline still to write (14 sections)
1. Critical review: problem, audience, pain numbers, competitors (Carvana, CarMax, KBB ICO, Peddle, private sale), our differentiation.
2. Scope: MVP / V1 / stretch, with the riskiest parts and their fallbacks.
3. Architecture: Mermaid diagram and component list.
4. Data model: DDL.
5. Pricing engine: formula and worked example (above).
6. Prompts (a)–(e) with JSON schemas, validation and prompt-injection defenses.
7. RAG design.
8. 360° viewer: photo-spin first, then the 3D model in `<model-viewer>`.
9. Evaluation plan with a plain-LLM baseline and table templates.
10. Pilot plan.
11. Risks & ethics.
12. Two-week build plan.
13. Report outline mapped to the rubric.
14. Presentation plan: 3 slides, 5-minute script, Q&A bank.

## Assumptions to confirm with the user
- Team size: assumed 4 (A product/pilot, B frontend, C AI, D backend).
- Deadlines: presentation ~Dec 9, report ~Dec 12, 2026.
- Who pays for the Anthropic API key. Budget: assumed ~$80–150 total.
- Vercel and Supabase accounts: probably sign in with GitHub `socialridestx-cloud`.
- Whether to buy MarketCheck access or use sample comps.
- Ground-truth test cars: our 6 Turo fleet cars with known VINs, plus team members' cars.
