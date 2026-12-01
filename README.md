# Landside Motors

AI-assisted car buy/sell site (UT class final project; a demo, not a real dealership).
Live: https://landside-motors.vercel.app

**AI reads the photos; code sets the price.** Gemini identifies the car, finds damage, explains the
offer and talks with the seller. Every dollar amount comes from fixed code (`lib/pricing.ts`,
`lib/negotiation.ts`), and every AI reply is checked before the seller sees it.

## Run it on your computer
```
npm install
cp .env.example .env.local   # add a free Gemini key from aistudio.google.com; without one the AI runs in a labeled offline mode
npx tsx scripts/seed.ts      # loads the 5 starter inventory cars
npm run dev                  # http://localhost:3300
npm test                     # pricing engine + negotiation guardrail tests
```
With `KV_REST_API_URL`/`KV_REST_API_TOKEN` empty, data is saved in `.data/`. If you copy the
production Redis values in, your local site reads and writes the **live** database.

Full demo run against any copy of the site: `node scripts/run-demo.mjs https://landside-motors.vercel.app`

## Deploy
Hosted on Vercel (free plan) with Upstash Redis (free). `npx vercel deploy --prod` from this folder.
Secrets (`GEMINI_API_KEY`, `ADMIN_PASSCODE`, `KV_*`) live in Vercel's environment settings, never in git.

## Where things are
| Path | What it is |
|---|---|
| `app/` | Pages (home, sell, inventory, cars/[id], vin, how-it-works, admin) and `app/api/*` server routes |
| `components/` | UI pieces: sell flow, offer + negotiation view, photo spin, damage pins, help chat |
| `lib/pricing.ts` | Offer formula (no AI): market price − repairs − holding − fees − margin |
| `lib/negotiation.ts` | Negotiation policy (step limits, rounds, ceiling) + dollar-figure validator |
| `lib/recon.ts` | Repair-cost table (AI names the damage, this table prices it) |
| `lib/ai/` | Gemini client with model fallback, prompts, JSON schemas, negotiation agent, help agent |
| `lib/kb/docs.ts` | Policy documents the help chat answers from (with citations) |
| `lib/nhtsa.ts` | VIN decode + recalls (NHTSA, free) |
| `lib/market.ts` | Comparable listings (labeled sample data, or MarketCheck with a key) |
| `lib/store.ts` | Storage: Upstash Redis on Vercel, JSON files locally |
| `lib/server.ts` | Rate limits, daily caps, upload budget, seller-safe report view |
| `public/demo/rav4` | Sample car: licensed photos of a damaged RAV4 (CC BY 2.0, plate blurred, no metadata) and a saved result |
| `docs/` | Project plan and the team brief |

## Safety rules for the public site
- Cars bought from real sellers stay in "review" (not public) until approved in `/admin`. Only `/api/sell/demo` can create the demo car, which skips review.
- Seller photos expire after 7 days unless we buy the car; sellers can delete their data from the report page.
- Per-visitor and site-wide daily limits on offers, chats, negotiation messages and photo bytes.
- `/admin` locks a connection out for 15 minutes after 5 wrong passcodes.
