# Run of show: 5:00 total, at least 1:00 for questions

**Setup (before class):**
- Use the classroom computer, signed out, in a private window.
- Open https://landside-motors.vercel.app and the slides PDF.
- Zoom the browser to 125%.
- In a second tab, log in to `/admin` with the team passcode. Approval is the one team-only step.
- Close the help chat.
- Rehearse the walkthrough on this exact computer at least twice. If the provider is slow, see "Fallbacks".

| Time | Who | What's on screen | Say (short) |
|---|---|---|---|
| 0:00–0:30 | Speaker 1 | Slide 1 | Sellers in Dallas walk into a dealer without knowing why the offer is what it is. Our pilot: show each visible finding, its repair estimate, and how it changes the offer, before the visit. Buyers then see the same evidence. It's a hypothesis we're testing. |
| 0:30–0:50 | Speaker 1 | Slide 2 | AI reads the photos and explains. Code sets every dollar: VIN lookup, comparable listings, repair table, negotiation limits. Market data is sample data in this demo. |
| 0:50–1:10 | Speaker 2 | Site home → **Sell my car** → **Damaged 2017 RAV4** | This is a real damaged car, licensed photos, plate blurred. Two photos: the quick path. |
| 1:10–1:40 | Speaker 2 | **Analyze photos** (≈8 s) | While it runs: the photos go to Google Gemini; nothing is uploaded until this button. |
| 1:40–2:30 | Speaker 2 | Result: 1 · Estimated offer → 2 · What changed it → click the hood-dent thumbnail | Offer, then the two repairs, each linked to the exact photo. "Rear: not photographed" so it's preliminary, never assumed clear. |
| 2:30–3:00 | Speaker 2 | **Counter** → type "I was hoping for $17,000" | The agent moves one step, at most $400. Code decides the price; the AI only writes the sentence. |
| 3:00–3:30 | Speaker 3 | **Accept** → admin tab: **Approve & list** → open listing signed out | Nothing goes public until the team approves. Seller ZIP and email never appear. |
| 3:30–4:00 | Speaker 3 | Listing → **Condition** tab → open the windshield finding full size | The buyer sees the same finding on the same photo. |
| 4:00–5:00 | All | Slide 3 (evidence and limits) | Pilot evidence so far, limits, then questions. |

**Fallbacks:**
- **Provider slow or down:** open the saved report from the rehearsal, which is labeled with its date. Say plainly: "This is a saved run from rehearsal; the provider is down."
- **Quota hit:** same fallback. Run the walkthrough no more than twice on presentation day before class.

**Likely questions (one-line answers):**
- *Can the AI be tricked into paying more?* No. Prices come from code with hard limits, and every dollar in a reply is checked.
- *How accurate is the damage detection?* In our 15-case evaluation: 0 false findings; 2 of 12 damage items missed, both in blurred photos, which were sent to a person instead of being called clean. Two cars only, so it's early evidence.
- *Real market data?* The demo uses labeled sample listings; the adapter for a paid listings API is in place.
- *Privacy?* The public demo uses team-approved sample cars because the free AI tier may keep images. Our copies are deleted after 7 days or on request.
