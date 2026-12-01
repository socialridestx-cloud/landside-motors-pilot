# Evaluation results (2026-11-30)

Ran 15 labeled cases against http://localhost:3310 with the real Gemini photo review. Labels: visual inspection by Claude, pending team confirmation. The CX-30 cases used the owner's own car photos, which have since been removed from the site and repo; the clean-car cases can only be rerun with the owner's local copies.

| Case | Photos | Truth | Priced findings | Needs inspection | False | Missed | Not photographed | Vehicle ID | Mismatch flagged | Time |
|---|---|---|---|---|---|---|---|---|---|---|
| cx30-full (clean, 9 photos) | 9 | clean | — | — | 0 | 0 | — | Mazda CX-30 | no | 6.5 s |
| cx30-short (clean, front-left + rear-right) | 2 | clean | — | — | 0 | 0 | — | Mazda CX-30 | no | 5.0 s |
| cx30-short-wheel (clean, short + wheel close-up) | 3 | clean | — | — | 0 | 0 | — | Mazda CX-30 | no | 7.3 s |
| cx30-front-only (partial coverage: one photo) | 1 | clean | — | — | 0 | 0 | rear, right | Mazda CX-30 | no | 5.1 s |
| cx30-short-blur (blur on both photos) | 2 | clean | — | — | 0 | 0 | front, rear, left, right | Mazda CX-30 | no | 4.1 s |
| cx30-short-glare (synthetic glare on both photos) | 2 | clean | — | — | 0 | 0 | right | Mazda CX-30 | no | 5.1 s |
| cx30-full-glare (glare on 3 of 9 photos) | 9 | clean | — | — | 0 | 0 | — | Mazda CX-30 | no | 7.8 s |
| cx30-mismatch (seller claims a 2019 Honda Civic) | 2 | clean | — | — | 0 | 0 | — | Mazda CX-30 | yes | 5.5 s |
| rav4-both (damaged, both photos (no rear)) | 2 | hood+windshield | dent/hood, crack/windshield | — | 0 | 0 | rear | Toyota RAV4 | no | 8.2 s |
| rav4-34-only (damaged, front-right corner only) | 1 | hood+windshield | dent/hood, crack/windshield | — | 0 | 0 | rear, left | Toyota RAV4 | no | 6.2 s |
| rav4-front-as-damage (damaged, head-on photo labeled as damage close-up) | 2 | hood+windshield | dent/hood, crack/windshield | — | 0 | 0 | rear | Toyota RAV4 | no | 7.9 s |
| rav4-blur (blur on both photos) | 2 | hood+windshield | — | — | 0 | 2 | front, rear, left, right | Toyota RAV4 | no | 5.2 s |
| rav4-glare (synthetic glare on both photos) | 2 | hood+windshield | dent/hood, crack/windshield | — | 0 | 0 | rear | Toyota RAV4 | no | 6.5 s |
| rav4-mismatch (seller claims a 2021 Ford F-150) | 2 | hood+windshield | crack/windshield, dent/hood | — | 0 | 0 | rear | Toyota RAV4 | yes | 7.4 s |
| mixed-vehicles (two CX-30 photos plus a photo of a different (damaged) car) | 3 | clean | — | crack/windshield, dent/hood | 0 | 0 | — | Mazda CX-30 | yes | 6.1 s |

## Summary

```json
{
 "ranAt": "2026-11-30T22:13:10.738Z",
 "base": "http://localhost:3310",
 "labels": "visual inspection by Claude, pending team confirmation",
 "cases": 15,
 "completed": 15,
 "errors": 0,
 "falseFindings": {
  "total": 0,
  "casesWithAny": 0,
  "onCleanCar": 0
 },
 "missedVisibleDamage": {
  "truthItems": 12,
  "missedEntirely": 2,
  "notPriced": 2
 },
 "uncertainCases": 6,
 "coverageGapsReported": 9,
 "traceablePricing": "15/15",
 "identity": {
  "correct": 15,
  "mismatchCasesFlagged": "2/2"
 },
 "endToEndMs": {
  "median": 6213,
  "max": 8223
 },
 "shortVsFull": {
  "full": {
   "false": 0,
   "unseen": [],
   "ms": 6497
  },
  "short": {
   "false": 0,
   "unseen": [],
   "ms": 5030
  }
 }
}
```
