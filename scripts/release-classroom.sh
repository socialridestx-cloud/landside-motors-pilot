#!/usr/bin/env bash
# Owner-run release of the classroom build to the live site (https://landside-motors.vercel.app).
# 1) deploys this folder to production, 2) reloads the five starter cars with corrected labels,
# 3) creates the two demo listings through the public seller flow (they wait for team approval).
# Usage: bash scripts/release-classroom.sh
set -euo pipefail
cd "$(dirname "$0")/.."
echo "Releasing commit $(git rev-parse --short HEAD) on branch $(git branch --show-current)"
if [ -n "$(git status --porcelain)" ]; then echo "Working tree has uncommitted changes; stopping."; exit 1; fi
npx vercel deploy --prod --yes
# Database settings for the starter-car reload (saved in an ignored local folder, never committed).
mkdir -p .data-pilot
npx vercel env pull .data-pilot/.env.vercel --environment=development --yes
npx tsx --env-file=.data-pilot/.env.vercel scripts/seed.ts
node scripts/prepare-demo-listings.mjs https://landside-motors.vercel.app
