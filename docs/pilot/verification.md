# Verification record (2026-11-30)

**Code commit tested:** private `96a1125` on `pilot-photo-evidence`, the same code as public `landside-motors-pilot` main at the release commit, which adds only this record and the docs.

**Environments:**
- **Local:** `next dev` on this Mac with a file store (`LM_STORE=files`), the real Gemini key and the real Cloudflare Workers AI token.
- **Preview:** a Vercel preview deployment of the same code (behind Vercel login, no AI keys). The URL is in the owner's Vercel dashboard.
- **Production:** https://landside-motors.vercel.app. Still serves the **old build**. The deploy was blocked for the assistant; the owner runs `bash scripts/release-classroom.sh`.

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

## Not yet verified
| Check | Result | Why / who |
|---|---|---|
| Production serves the release commit; homepage and core routes open signed out | **Unverified** | the deploy needs the owner (`bash scripts/release-classroom.sh`) |
| First-time visitor runs live GenAI on the RAV4 fixture on production | **Unverified** | after the deploy; the assistant then runs it signed out |
| Approved RAV4/Mazda listing and illustration open on production | **Unverified** | needs the owner's `/admin` approvals (team passcode) |
| iPhone Safari photo flow (Choose photos, Take photos, denial) on a real device | **Unverified** | needs a person with an iPhone; emulation and jsdom only so far |
| Five-minute rehearsal on the classroom computer | **Unverified** | in person |
| Stakeholder pilot (5–10 sessions) | **Not started** | `docs/pilot/pilot-kit.md` is ready; report completed sessions only |
| Preview signed out | **Unverified** | Vercel Deployment Protection (302 to login); the preview also has no AI keys |

## Is the core differentiator demonstrable?
**Yes, on the fixture, locally.** From the result page a viewer can:
- point to the photo behind each deduction (thumbnail → photo with box),
- read the deduction (repair range → amount subtracted),
- and find the same finding on the approved buyer listing (Condition tab → same photo).

Whether real users can do this unaided is what the pilot measures. There are no user results yet.

**Data labels:** fixture-based results (RAV4, CX-30), mocked results (all `tests/` AI/provider stand-ins), and user results (none yet) are kept separate above.
