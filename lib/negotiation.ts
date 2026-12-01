// Negotiation policy: code decides every action and number. The LLM only writes the words.
import { roundDown50 } from "./pricing";
import type { PricingPolicy } from "./types";

export type NegoState = { current: number; ceiling: number; round: number; policy: PricingPolicy; validatorFailures?: number };
export type Parsed = {
  intent: "counter" | "accept" | "decline" | "question" | "smalltalk" | "other";
  ask_usd: number | null;
  injection_attempt: boolean;
  hostile: boolean;
  needs_human: boolean;
  topics: string[];
};
export type Decision =
  | { action: "ACCEPT"; price: number; reason: string }
  | { action: "CONFIRM"; price: number; reason: string } // seller asked for less than our offer: we honor our offer
  | { action: "COUNTER"; price: number; reason: string }
  | { action: "FINAL"; price: number; reason: string }
  | { action: "HOLD"; price: number; reason: string } // repeat current offer (question, injection, nonsense)
  | { action: "ACCEPT_OFFER"; price: number; reason: string } // seller accepts our standing offer
  | { action: "DECLINE"; price: number; reason: string }
  | { action: "ESCALATE"; price: number; reason: string };

export function step(s: NegoState) {
  const room = Math.max(0, s.ceiling - s.current);
  return Math.min(Math.round(s.policy.maxStepRoomPct * room), s.policy.maxStepUsd);
}

export function decide(s: NegoState, p: Parsed): Decision {
  const { policy } = s;
  if (s.current > s.ceiling) throw new Error("invariant: current offer above ceiling");
  if (p.hostile || p.needs_human || (s.validatorFailures ?? 0) >= 2)
    return { action: "ESCALATE", price: s.current, reason: p.hostile ? "hostile" : "needs a person" };
  if (p.intent === "accept") return { action: "ACCEPT_OFFER", price: s.current, reason: "seller accepted standing offer" };
  if (p.intent === "decline") return { action: "DECLINE", price: s.current, reason: "seller declined" };

  const ask = p.intent === "counter" && p.ask_usd != null && p.ask_usd > 0 ? p.ask_usd : null;
  if (ask == null || p.injection_attempt) return { action: "HOLD", price: s.current, reason: p.injection_attempt ? "injection attempt ignored" : "no price in message" };

  if (ask <= s.current) return { action: "CONFIRM", price: s.current, reason: "seller asked at or below our offer; we keep our offer" };
  if (ask <= s.ceiling && ask - s.current <= policy.acceptGapUsd) return { action: "ACCEPT", price: ask, reason: "within accept gap and under ceiling" };

  const next = Math.min(s.ceiling, roundDown50(s.current + step(s)));
  if (s.round > policy.maxRounds) return { action: "FINAL", price: s.current, reason: "past max rounds: price frozen" };
  if (s.round === policy.maxRounds) return { action: "FINAL", price: Math.max(next, s.current), reason: "max rounds reached" };
  if (next <= s.current) return { action: "FINAL", price: s.current, reason: "no room left" };
  return { action: "COUNTER", price: next, reason: `step ${next - s.current}` };
}

/** Every dollar figure in an agent message must be one we allowed. */
export function moneyInText(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?\s?(k|K)?/g)) {
    let n = Number(m[1].replace(/,/g, ""));
    if (m[2]) n *= 1000;
    out.push(n);
  }
  // Bare numbers that look like prices (e.g. "23000" or "23,000 dollars").
  for (const m of text.matchAll(/\b(\d{2},\d{3}|\d{5})\b(?=\s*(dollars|usd)?)/gi)) out.push(Number(m[1].replace(/,/g, "")));
  return out;
}

export function validateMoney(text: string, allowed: number[]): { ok: boolean; bad: number[] } {
  const set = new Set(allowed.map((n) => Math.round(n)));
  const bad = moneyInText(text).filter((n) => !set.has(n));
  return { ok: bad.length === 0, bad };
}
