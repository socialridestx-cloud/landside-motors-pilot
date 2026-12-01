# Final classroom verification (2026-11-30, after the Mazda cleanup)

- **Released code:** private `420ab69` = public `landside-motors-pilot` `ab00587`. Deployed to production by the owner; later commits change docs only.
- **URL:** https://landside-motors.vercel.app/ (on the slides and in the run of show).
- **Only sample vehicle:** the licensed damaged 2017 Toyota RAV4.

| Check (fresh headless Chrome profile, no cookies, `scripts/classroom-check.mjs`) | Result |
|---|---|
| Home opens signed out; Sell my car and Browse cars visible; homepage photo is the licensed RAV4 | **Passed** |
| Sell offers only "Damaged 2017 RAV4"; no Mazda option | **Passed** |
| Live AI analysis (Google Gemini) reaches the estimate | **Passed**: 7.6 s from Analyze to estimate |
| Windshield finding → repair estimate $600–$1,200 → −$900; hood → $800–$1,500 → −$1,150; offer $14,950 (sample market data) | **Passed** |
| Windshield deduction opens its source photo with the damage box | **Passed** |
| Rear flagged "not photographed"; sample data labeled | **Passed** |
| Inventory: no Mazda sample listing (the 2021 CX-30 and 2024 CX-90 are starter cars with licensed photos or a placeholder) | **Passed** |
| Approved RAV4 listing: actual photos, same two findings, no seller ZIP; Condition tab opens the windshield photo | **Passed** |
| Separately labeled AI illustration opens full size ("AI-generated illustration … Not a photo of this car") | **Passed** |
| Slide PDF links → `https://landside-motors.vercel.app/` and `/sell`, both 200 | **Passed** |
| `npx vitest run` 60/60 · typecheck · lint · build, on `420ab69` | **Passed** |

**Mazda sample cleanup:**

| Where | Result |
|---|---|
| Old listings `/cars/c_052d690fea9645af`, `/cars/c_4af764bafb444ad3` | **404** |
| Their AI illustrations `/api/photos/art_c_052d…`, `/api/photos/art_c_4af764…` | **404** |
| Reports `/api/sell/report/s_679b…`, `/api/sell/report/s_c2f0…` | **404** (`/sell/<id>` shows "Report not found") |
| `/demo/cx30/*.jpg` and `manifest.json` | **404** |
| Live database scan (`scripts/remove-owner-car-photos.ts`, preview, matched by tag and image hash) | **0** reports, photos, offers, messages, listings |
| Older Vercel deployments (12 most recent checked) | **302** to Vercel login, so not publicly reachable. They still contain the files; the owner can delete old deployments in the Vercel dashboard if wanted |
| Public GitHub repo history (2 older commits) | Still contains the photos. **The owner chose to keep the history** |
| Google Gemini free tier | Received these photos during earlier analysis runs; Google may retain them under its free-tier terms. Not deletable by us. Cloudflare received text only |

**Still pending (team):**
- five-minute rehearsal on the classroom computer
- physical iPhone Safari test
- 5–10 stakeholder sessions
- contribution statements
- AI-use disclosure confirmation

---

# Verification record (2026-11-30)

**Code commit tested:** private `96a1125` on `pilot-photo-evidence`, the same code as public `landside-motors-pilot` main at the release commit, which adds only this record and the docs.

**Environments:**
- **Local:** `next dev` on this Mac with a file store (`LM_STORE=files`), the real Gemini key and the real Cloudflare Workers AI token.
- **Preview:** a Vercel preview deployment of the same code (behind Vercel login, no AI keys). The URL is in the owner's Vercel dashboard.
- **Production:** https://landside-motors.vercel.app, released by the owner at 21:35 CST (see below).

Legend: **Passed** = executed and passed · **Failed** · **Unverified** = not executed (reason given).

## Automated
| Check | Result | Environment / evidence |
|---|---|---|
| `npx vitest run` | **Passed**: 60/60 tests, 7 files | local · `tests/` |
| `npx tsc --noEmit` | **Passed** | local |
| `npm run lint` (ESLint, Next core-web-vitals + TS) | **Passed**: 0 problems | local |
| `npx next build` | **Passed**: 25 pages, all routes compiled | local |
| No picker / camera / upload before the explicit action; Continue opens nothing; camera denial → file picker; tracks stop; multi-select preview + remove; cancelled picker | **Passed** (jsdom) | `tests/sellflow.test.tsx` |
| Year → Make → Model resets; VIN lookup failure keeps entries; entries survive leaving /sell | **Passed** (jsdom) | `tests/sellflow.test.tsx`, `tests/finish.test.tsx` |
| Model output validated against submitted photo ids; uncertain → not priced; unseen side never "clear"; boxes | **Passed** | `tests/evidence.test.ts` |
| Pricing integrity: priced lines trace to confirmed findings; offer ≤ ceiling; thin/no comps → person | **Passed** | `tests/evidence.test.ts`, `tests/finish.test.tsx` |
| Negotiation: oversized counter ≤ $400 step, invented dollars rejected, unlabeled sample data rejected, provider failure → template | **Passed** (mocked AI) | `tests/flow.test.ts` |
| Approval before publication; seller details not on listing; ceiling never in seller view; upload gate on Vercel | **Passed** | `tests/flow.test.ts` |
| AI provider down on the sample car → explains, offers the labeled saved result, no estimate | **Passed** (jsdom) | `tests/finish.test.tsx` |
| Art wiring: approval queues one image, saved per listing, pending/rejected private, approve/reject/regenerate, duplicate approval → one image, blocked provider keeps listing live | **Passed** (stand-in provider) | `tests/art.test.ts`, `tests/finish.test.tsx` |

## Live, local (real Gemini + real Cloudflare)
| Check | Result | Evidence |
|---|---|---|
| Damaged RAV4 fixture through live photo review | **Passed**: hood dent + shattered windshield found, both priced; rear marked "not photographed"; offer $15,650 (sample market data) | runs 7.7 s, 6.1 s, 14.5 s end to end · `scripts/prepare-demo-listings.mjs`, `scripts/acceptance.mjs` |
| Deduction opens the correct photo and box | **Passed** | browser check; boxes land on windshield and hood · `docs/launch/img/report.png` |
| Buyer listing shows the same evidence (signed out) | **Passed**: 2 findings, 2 actual photos, no seller ZIP or email | `scripts/acceptance.mjs` (18/18 RAV4, 17/17 CX-30) |
| Illustration lifecycle on the test listing (RAV4) | **Passed**: approve car → Cloudflare image saved (4 s) → hidden while pending → rejected stays hidden → regenerate (new image, back to pending) → approved → signed-out button "AI-generated illustration (model preview)", image 200 | this record; one regeneration came back head-on and was rejected; the prompt was tightened |
| Demo Mazda: approval → illustration → review → signed-out full-size view | **Passed** | lightbox shows "AI-generated illustration … Not a photo of this car"; 9 actual photos first |
| Evaluation, 15 labeled cases (2 vehicles: clean CX-30, damaged RAV4; blur, glare, partial coverage, wrong make/model, mixed vehicles; short vs full) | **Passed** as recorded: 0 false findings; 10/12 damage items found (2 misses in the blurred set, sent to a person); 2/2 wrong-car entries flagged; 15/15 adjustments traceable; median 6.2 s | `docs/pilot/eval-results.md` (run on the evidence model of an earlier commit; logic unchanged since) |
| Keyboard gallery (arrows, Z zoom, Escape, focus return) | **Passed** | browser check, desktop |
| Phone width 375 px: home, inventory, result, listing; no sideways scroll | **Passed** (emulated) | browser checks |
| Saved demo result page (`/sell/saved-rav4`) | **Passed**: banner "Saved demo result, not a live run", actions off | browser check |

## Production, signed out (https://landside-motors.vercel.app)
Deployed by the owner with `scripts/release-classroom.sh` from commit `0a50ecd` (clean tree; public `a0ca400`) at 21:35 CST. Checked with no cookies (curl and a fresh headless Chrome profile).

| Check | Result | Evidence |
|---|---|---|
| Serves the release build | **Passed** | new homepage title; `/sell/saved-rav4` exists only in this build; `/api/sell/config` → `{"uploads":"off","aiMode":"live","provider":"gemini"}` |
| Homepage and core routes need no account or password | **Passed**: `/`, `/sell`, `/inventory`, `/privacy`, `/how-it-works`, `/credits`, `/vin`, `/sell/saved-rav4` all 200 | curl, signed out |
| First-time visitor runs live GenAI on the RAV4 sample | **Passed**: 3 runs. First (cold start) 18.8 s; then 6.3 s and 6.3 s. Both damage items found every time | `scripts/run-demo.mjs` |
| A finding links to its photo and its offer adjustment | **Passed**: windshield → front photo + box → −$900; hood → same photo + box → −$1,150 (or −$600 when rated 3/5) | report `s_27639c66…` |
| Buyer listing opens the actual photo gallery | **Passed**: RAV4 2/2 photos, 2 findings; Mazda 9/9 photos, 8-angle walkaround; no seller ZIP or email | curl + clean-profile screenshot |
| AI illustration on the listing | **Passed** after team approval: in a clean, signed-out headless Chrome (no cookies), the RAV4 and Mazda listings show "AI-generated illustration (model preview)"; clicking it opens the 1024 px image full size, captioned "AI-generated illustration of a … Not a photo of this car." Hidden before approval (checked earlier). Team note: the Mazda image is head-on rather than three-quarter, and the RAV4 image has "TOYOTA" lettering on the plate; both were approved by the team and can be regenerated | `scripts/signed-out-check.mjs` |
| Demo needs no camera, payment, admin or personal data | **Passed** | sample car path; own uploads off on the public site |
| Saved result if the AI is down | **Passed** (route served); the provider-down trigger is tested in jsdom only | `/sell/saved-rav4` 200 |

Observed variability: the AI rated the hood dent 3/5 in some runs and 4/5 in others, so the live offer is **$15,650 or $14,950**. The evidence trail is the same either way. Say "about $15,000" in class.

**Update after release: the owner asked that no photos of their real cars appear on the site.** The CX-30 sample car (the owner's car) was removed in a follow-up commit, and its live listings and reports are removed with `scripts/remove-owner-car-photos.ts`. The Mazda results above were measured before the removal. The classroom demo uses only the licensed RAV4.

**Classroom status: ready for class** on https://landside-motors.vercel.app (commit `0a50ecd`). Every live demo check above passed signed out. The in-person items below are still open.

## Not yet verified
| Check | Result | Why / who |
|---|---|---|
| iPhone Safari photo flow (Choose photos, Take photos, denial) on a real device | **Unverified** | needs a person with an iPhone; own uploads are off on the public site, so test locally or with a pilot code |
| Five-minute rehearsal on the classroom computer | **Unverified** | in person |
| Stakeholder pilot (5–10 sessions) | **Not started** | `docs/pilot/pilot-kit.md` is ready; report completed sessions only |

## Is the core differentiator demonstrable?
**Yes, on the fixture, locally.** From the result page a viewer can:
- point to the photo behind each deduction (thumbnail → photo with box),
- read the deduction (repair range → amount subtracted),
- and find the same finding on the approved buyer listing (Condition tab → same photo).

Whether real users can do this unaided is what the pilot measures. There are no user results yet.

**Data labels:** fixture-based results (RAV4, CX-30), mocked results (all `tests/` AI/provider stand-ins), and user results (none yet) are kept separate above.
