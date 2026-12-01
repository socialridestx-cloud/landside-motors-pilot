// Output schemas for every model call. Kept to plain types/enums (no numeric or regex constraints) so
// they work as structured-output schemas; ranges are clamped in code after parsing.
import { z } from "zod/v4";

export const BODY_TYPES = ["sedan", "hatchback", "coupe", "suv", "crossover", "pickup", "minivan", "wagon", "convertible", "van"] as const;
export const PANELS = [
  "front_bumper", "rear_bumper", "hood", "roof", "trunk_liftgate", "fender_fl", "fender_fr", "quarter_rl", "quarter_rr",
  "door_fl", "door_fr", "door_rl", "door_rr", "mirror_l", "mirror_r", "windshield", "rear_glass", "side_glass",
  "headlight", "taillight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr", "tire", "seat_front", "seat_rear",
  "dashboard", "headliner", "carpet", "trunk_area", "other",
] as const;
export const DAMAGE_TYPES = ["scratch", "scuff", "dent", "crack", "chip", "rust", "curb_rash", "stain", "tear", "burn", "wear", "broken", "missing"] as const;
export const QUALITY_ISSUES = ["blurry", "too_dark", "glare", "too_far", "obstructed", "cropped", "wrong_angle"] as const;

export const VehicleIdSchema = z.object({
  make: z.string(),
  model: z.string(),
  year_min: z.number().int(),
  year_max: z.number().int(),
  body_type: z.enum(BODY_TYPES),
  likely_trim: z.string().nullable(),
  trim_confidence: z.number(),
  color: z.string(),
  visible_vin: z.string().nullable(),
  odometer: z.number().int().nullable(),
  confidence: z.number(),
  needs_user_confirmation: z.boolean(),
  evidence: z.array(z.object({ photo_id: z.string(), cue: z.string() })),
});

export const DamageSchema = z.object({
  photo_id: z.string(),
  angle_matches: z.boolean(),
  observed_angle: z.string(),
  quality: z.object({ usable: z.boolean(), issues: z.array(z.enum(QUALITY_ISSUES)) }),
  panels_visible: z.array(z.enum(PANELS)),
  same_vehicle: z.boolean(), // false if this photo seems to show a different vehicle from the others
  no_damage_visible: z.boolean(),
  findings: z.array(
    z.object({
      panel: z.enum(PANELS),
      location_detail: z.string(),
      damage_type: z.enum(DAMAGE_TYPES),
      severity: z.number().int(),
      size: z.enum(["small_lt_2in", "medium_2_6in", "large_gt_6in"]),
      confidence: z.number(),
      box_2d: z.array(z.number()).nullable(), // [ymin, xmin, ymax, xmax], 0–1000
      description: z.string(),
    }),
  ),
});

export const DamageBatchSchema = z.object({ photos: z.array(DamageSchema) });

/** One call for the whole car: identity + per-photo condition (fits free-tier rate limits). */
export const FullAnalysisSchema = z.object({ vehicle: VehicleIdSchema, photos: z.array(DamageSchema) });

export const OfferExplainSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  factors: z.array(z.object({ label: z.string(), effect_usd: z.number().int(), reason: z.string() })),
});

export const NegoParseSchema = z.object({
  intent: z.enum(["counter", "accept", "decline", "question", "smalltalk", "other"]),
  ask_usd: z.number().int().nullable(),
  injection_attempt: z.boolean(),
  hostile: z.boolean(),
  needs_human: z.boolean(),
  topics: z.array(z.enum(["comps", "condition", "recon", "pickup", "title", "payment", "timing", "other"])),
});

export const NegoWriteSchema = z.object({ message: z.string() });
