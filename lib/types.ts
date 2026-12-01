// Shared domain types. Money is always integer US dollars.

export const ANGLES = [
  { id: "front", label: "Front", hint: "Stand 8–10 ft back, whole car in frame", spin: 0 },
  { id: "front_left", label: "Front-left corner", hint: "45° from the front, driver side", spin: 1 },
  { id: "left", label: "Driver side", hint: "Straight on, whole side in frame", spin: 2 },
  { id: "rear_left", label: "Rear-left corner", hint: "45° from the rear, driver side", spin: 3 },
  { id: "rear", label: "Rear", hint: "Stand 8–10 ft back", spin: 4 },
  { id: "rear_right", label: "Rear-right corner", hint: "45° from the rear, passenger side", spin: 5 },
  { id: "right", label: "Passenger side", hint: "Straight on, whole side in frame", spin: 6 },
  { id: "front_right", label: "Front-right corner", hint: "45° from the front, passenger side", spin: 7 },
  { id: "wheel", label: "A wheel and tire", hint: "Close enough to see the rim edge", spin: null },
  { id: "interior_front", label: "Front seats", hint: "From the open driver door", spin: null },
  { id: "interior_rear", label: "Back seats", hint: "From an open rear door", spin: null },
  { id: "dashboard", label: "Dashboard / odometer", hint: "Car on, odometer readable", spin: null },
  { id: "trunk", label: "Trunk / cargo area", hint: "Hatch open", spin: null },
  { id: "vin_plate", label: "VIN plate", hint: "Driver door jamb sticker or windshield plate", spin: null },
  { id: "damage_1", label: "Damage close-up (optional)", hint: "Any scratch, dent or stain", spin: null },
  { id: "damage_2", label: "Damage close-up (optional)", hint: "Another one, if any", spin: null },
] as const;
export type AngleId = (typeof ANGLES)[number]["id"];
export const REQUIRED_ANGLES: AngleId[] = ["front", "front_left", "left", "rear_left", "rear", "rear_right", "right", "front_right"];
/** Short photo path: one front corner, the opposite rear corner, plus an optional damage close-up. */
export const SHORT_PATH = { front: ["front_left", "front_right"] as AngleId[], rear: ["rear_right", "rear_left"] as AngleId[] };
export const INTERIOR_ANGLES: AngleId[] = ["interior_front", "interior_rear", "dashboard", "trunk"];

/** Areas of the car the photo review must see before it can say an area has no visible damage. */
export const ZONES = {
  front: ["front_bumper", "hood", "headlight", "windshield"],
  rear: ["rear_bumper", "trunk_liftgate", "taillight", "rear_glass"],
  left: ["door_fl", "door_rl", "fender_fl", "quarter_rl", "mirror_l"],
  right: ["door_fr", "door_rr", "fender_fr", "quarter_rr", "mirror_r"],
} as const;
export type Zone = keyof typeof ZONES;
export type Coverage = { seen: Zone[]; unseen: Zone[]; adequate: boolean; unusablePhotos: string[] };

export type Photo = { id: string; submissionId: string; angle: AngleId; path: string; width: number; height: number; quality?: { usable: boolean; issues: string[] }; findings?: Finding[]; analyzed?: boolean; analysisMs?: number; panelsVisible?: string[] };

export type Finding = {
  id: string;
  photoId: string;
  panel: string;
  locationDetail: string;
  damageType: string;
  severity: number;
  size: string;
  confidence: number;
  bbox?: { x: number; y: number; w: number; h: number } | null;
  description: string;
  verifyInPerson: boolean;
  reconLow: number;
  reconHigh: number;
  mergedInto?: string | null;
  /** confirmed = priced into the offer; needs_inspection = too uncertain to price, checked in person. */
  status?: "confirmed" | "needs_inspection";
  uncertainty?: string | null;
};

export type VinData = {
  vin: string;
  make: string | null;
  model: string | null;
  modelYear: number | null;
  trim: string | null;
  bodyClass: string | null;
  driveType: string | null;
  engine: string | null;
  fuelType: string | null;
  errorCode: string | null;
  errorText: string | null;
  ok: boolean;
};

export type Recall = { campaign: string; component: string; summary: string; remedy: string; reportDate: string };

export type Comp = {
  source: string;
  sourceId: string;
  url: string | null;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  miles: number;
  listPrice: number;
  distanceMi: number | null;
  daysOnMarket: number | null;
  adjustedPrice?: number;
  isSample: boolean;
  priceType?: "asking" | "sold";
  observedAt?: string; // date the price was seen
  match?: "exact" | "broadened"; // exact = same year/make/model; broadened = nearby year or trim
};

export type CompsMeta = { source: string; isSample: boolean; retrievedAt: string; radiusMi: number; priceType: "asking" | "sold"; exact: number; broadened: number; droppedDuplicates: number; droppedStale: number };

export type History = { source: string; isSample: boolean; owners: number | null; accidents: number; titleBrand: string | null; lastOdometer: number | null };

export type PricingPolicy = {
  version: number;
  listToSalePct: number;
  mileageRate: Record<string, number>; // $/mile by segment
  baseRecon: number;
  reconContingency: number;
  holdingDays: number;
  holdingPerDay: number;
  fees: { pickup: number; title: number; listing: number; payment: number };
  targetMarginPct: number;
  minMarginPct: number;
  floorPct: number;
  maxStepUsd: number;
  maxStepRoomPct: number;
  acceptGapUsd: number;
  maxRounds: number;
  offerTtlDays: number;
  historyAdj: { perAccidentPct: number; multiOwnerPct: number };
  unseenZoneAllowance: number;
};

export type Valuation = {
  segment: string;
  comps: (Comp & { adjustedPrice: number })[];
  marketMedian: number;
  marketP25: number;
  marketP75: number;
  historyAdjPct: number;
  expectedSale: number;
  reconItems: { findingId: string; label: string; low: number; high: number; mid: number }[];
  reconFindingsMid: number;
  reconTotal: number;
  holding: number;
  fees: number;
  targetMargin: number;
  minMargin: number;
  rawOffer: number;
  offer: number;
  ceiling: number;
  floor: number;
  rounding: number;
  status: "offer" | "needs_review";
  reviewReasons: string[];
  policyVersion: number;
  compsMeta?: CompsMeta;
  /** Findings too uncertain to price: listed for inspection, not deducted. */
  inspectionItems?: { findingId: string; label: string; low: number; high: number }[];
  /** Coverage gap allowance: how much the offer could drop if unseen areas have damage (demo assumption). */
  unseenAllowance?: number;
};

export type OfferStatus = "pending" | "countered" | "accepted" | "declined" | "expired" | "escalated";

export type Offer = {
  id: string;
  submissionId: string;
  amount: number; // current standing offer
  initialAmount: number;
  ceiling: number; // never sent to the browser
  status: OfferStatus;
  round: number;
  expiresAt: string;
  acceptedAmount: number | null;
  declineReason: string | null;
  createdAt: string;
};

export type NegotiationTurn = {
  id: string;
  offerId: string;
  round: number;
  role: "seller" | "agent" | "system";
  message: string;
  parsed?: unknown;
  decidedAction?: string;
  decidedPrice?: number | null;
  validatorOk?: boolean;
  latencyMs?: number;
  createdAt: string;
};

export type VisionId = {
  make: string;
  model: string;
  year_min: number;
  year_max: number;
  body_type: string;
  likely_trim: string | null;
  trim_confidence: number;
  color: string;
  visible_vin: string | null;
  odometer: number | null;
  confidence: number;
  needs_user_confirmation: boolean;
  evidence: { photo_id: string; cue: string }[];
};

export type Submission = {
  id: string;
  createdAt: string;
  status: "uploading" | "analyzing" | "offered" | "needs_review" | "failed";
  isDemo: boolean;
  contactEmail: string | null;
  zip: string;
  statedYear: number | null;
  statedMake: string | null;
  statedModel: string | null;
  statedMileage: number;
  vin: string | null;
  vinData: VinData | null;
  recalls: Recall[];
  visionId: VisionId | null;
  idCheck: { matchesVin: boolean | null; mismatches: string[]; notes: string[] } | null;
  history: History | null;
  findings: Finding[];
  grade: "A" | "B" | "C" | "D" | null;
  gradeExplanation: string | null;
  valuation: Valuation | null;
  explanation: { headline: string; summary: string; factors: { label: string; effect_usd: number; reason: string }[] } | null;
  offerId: string | null;
  inventoryId: string | null;
  aiMode: "live" | "offline";
  timings: Record<string, number>;
  photoPath?: "short" | "full";
  fixture?: string | null; // team-approved sample car id (e.g. "rav4"); null for a seller's own photos
  coverage?: Coverage | null;
  catalog?: "supported" | "unsupported" | "unknown_year";
  manualReview?: string[];
  flags?: { findingId: string; note: string; createdAt: string }[];
};

export type ArtRecord = {
  status: "queued" | "generating" | "ready" | "failed" | "blocked";
  review: "pending" | "approved" | "rejected";
  url: string | null;
  prompt: string;
  model: string;
  sourceRefs: string[]; // approved photo URLs or licensed references used as visual input
  error: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
};

export type InventoryCar = {
  id: string;
  submissionId: string | null;
  source: "seller" | "manual" | "seed";
  vin: string | null;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  body: string;
  miles: number;
  color: string;
  drive: string | null;
  engine: string | null;
  price: number;
  cost: number | null;
  grade: "A" | "B" | "C" | "D" | null;
  photos: { url: string; angle: string; credit?: string; creditUrl?: string; license?: string; kind?: "actual" | "representative" }[];
  spin: string[]; // 8 perimeter photo urls, in order, when available
  findings: Pick<Finding, "id" | "panel" | "damageType" | "severity" | "description" | "verifyInPerson" | "bbox" | "photoId">[];
  findingPhotos: Record<string, string>; // photoId -> url
  recalls: Recall[];
  comps: Comp[];
  marketMedian: number | null;
  status: "available" | "pending" | "sold" | "review"; // review = waiting for team approval, not public
  photoIsModel: boolean; // true when photos are representative model photos, not this exact car
  highlights: string[];
  createdAt: string;
  art?: ArtRecord | null; // AI-generated studio illustration, kept apart from real photos
  mediaNote?: string | null; // e.g. a flagged photo mismatch
  sampleCondition?: boolean; // starter cars: condition notes are sample data, not an inspection
};

export type Order = { id: string; inventoryId: string; name: string; email: string; deposit: number; status: "reserved"; createdAt: string };

export type ChatLog = { id: string; sessionId: string; page: string; question: string; answer: string; citations: unknown; toolCalls: unknown; refused: boolean; latencyMs: number; createdAt: string };

export type Feedback = { id: string; flow: string; ease: number; trust: number; fairness: number; wouldUse: number; comment: string; createdAt: string };

/** Cars the public can see. Seller cars wait in "review" until the team approves them. */
export const isListed = (c: { status: string }) => c.status === "available" || c.status === "pending";
