# Pilot kit: 5–10 team-approved testers

**Goal.** Test the hypothesis: *Dallas-area owners selling a used car understand why their offer changed when every adjustment links to a photo finding, and a buyer can find the same evidence on the listing.* Report only completed results. Leave cells blank until a session happens.

## Who
- 5–10 people the team approves: ideally people who have sold a car or are about to, or who have shopped for one in DFW.
- Mix of devices: at least 2 iPhones (Safari), 2 Android phones, 2 laptops.
- No minors. No one who worked on the project.

## Before the session
- Use the public link (signed out). On the public demo, testers use the **sample cars**. Uploads of their own car need the team's pilot code. Only hand that out if the team has decided the free-tier photo terms are acceptable for that tester and the tester agreed to the consent text below.
- Have the timer and the data sheet open. Don't help unless the tester is stuck for 60 seconds (record it as an assist).

## Consent (read aloud, record "yes")
> This is a university class project, not a real dealership. We'll watch you use a website and take notes on what you do and say. We won't record your face or voice. If you upload photos of your own car, they go to Google's Gemini AI service on its free tier. Google may keep them and have people review them, and we can't delete Google's copy. We delete our copy within 7 days, or right away if you ask. You can stop at any time. Is that OK?

## Tasks
Read each task as written. Don't name buttons.
1. **Seller.** "You're thinking of selling a car and want to know what a dealer would pay before you go in. Use the site to get an estimate." (Sample car: *Damaged 2017 RAV4*, or their own with a pilot code.)
2. **Explain.** On the result, ask: "What is the estimate? What lowered it? Show me the photo that supports that." Then: "What hasn't been checked yet?"
3. **Disagree.** "Suppose you think one finding is wrong. What would you do?"
4. **Negotiate.** "Ask for $1,000 more."
5. **Buyer.** "Now you're a buyer. Find a car on the site, and find the photo that shows its biggest condition problem." (Use the approved RAV4 listing if it's listed; otherwise any seller-photo listing.)

## Measures (one row per tester)
| Measure | How |
|---|---|
| Completion | Task 1 reached an estimate without an assist (Y/N) |
| Time to estimate | Start of task 1 → estimate visible (seconds) |
| Photo effort | Photos added; taps on the photo step; retakes or removals |
| Explains the change | Task 2: names the right finding **and** its dollar effect (Correct / Partly / No) |
| Finds the evidence | Task 2: opens the supporting photo (Y/N, seconds) |
| Knows the limits | Task 2: names at least one unchecked item (unseen side, mechanical, VIN recalls) (Y/N) |
| Flag found | Task 3 (Y/N) |
| Buyer evidence | Task 5: opens the finding's photo on the listing (Y/N, seconds) |
| Ratings (1–5) | Ease · Trust in the number · Fairness · Would use before visiting a dealer |
| Quote | One sentence in their words |

## Data sheet (copy per tester)
```
Tester #: __  Device/browser: ________  Date: ____  Consent: Y/N  Own car? Y/N
T1 completed: Y/N  assists: __  time to estimate: ___ s  photos: __  taps on photo step: __  retakes/removals: __
T2 offer stated: Y/N  change explained: Correct/Partly/No  photo opened: Y/N (___ s)  limit named: Y/N
T3 flag found: Y/N    T4 counter sent: Y/N  reply understood: Y/N
T5 listing found: Y/N  finding photo opened: Y/N (___ s)
Ratings: ease _ trust _ fairness _ would use _
Quote: "_____________________________________________"
Problems seen: ____________________________________
```

## After
- Enter rows in `docs/pilot/pilot-results.md` (create it after the first session). Compute completion rate, median times, and the share who explained the change correctly and found the buyer evidence. Report *n*. With fewer than 10 testers, present counts ("4 of 6"), not percentages.
- The in-app feedback form (after accept or decline) also writes to the team dashboard. Use it as a secondary source only.
- Delete any tester's own-car submission after the session with "Delete my photos and data", unless they asked to keep it.
