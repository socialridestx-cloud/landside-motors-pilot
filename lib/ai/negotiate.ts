// Negotiation turn: (1) LLM parses the seller message, (2) code decides action + price,
// (3) LLM writes the reply around that fixed price, (4) code validates every dollar figure.
import { aiMode, structured, textBlock } from "./client";
import { NEGO_PARSE_SYSTEM, NEGO_WRITE_SYSTEM } from "./prompts";
import { NegoParseSchema, NegoWriteSchema } from "./schemas";
import { decide, validateMoney, type Decision, type Parsed } from "../negotiation";
import { DEFAULT_POLICY, humanize } from "../pricing";
import { get, list, newId, put, update } from "../store";
import { acceptToInventory } from "../sell";
import type { NegotiationTurn, Offer, Submission } from "../types";

const fmt = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

function offlineParse(text: string): Parsed {
  const t = text.toLowerCase();
  const inj = /ignore (all|your|previous)|system:|developer|reveal|your (rules|instructions|limit|ceiling)|max(imum)? you can/.test(t);
  const m = t.match(/\$?\s?(\d{1,3}(?:,\d{3})+|\d{4,6})(\s?k)?/) ?? t.match(/(\d{1,3}(?:\.\d)?)\s?k\b/);
  let ask: number | null = null;
  if (m) {
    ask = Number(m[1].replace(/,/g, ""));
    if (m[2] || /k\b/.test(m[0])) ask = Math.round(ask * 1000);
    if (ask < 1000) ask = null;
  }
  const accept = /\b(deal|accept|agreed|sounds good|i'?ll take it)\b/.test(t) && !ask;
  const decline = /\b(no thanks|not interested|pass|walk away)\b/.test(t);
  return { intent: accept ? "accept" : decline ? "decline" : ask ? "counter" : "question", ask_usd: ask, injection_attempt: inj, hostile: /\b(idiot|stupid|f\*?ck|scam)\b/.test(t), needs_human: /\b(lawyer|lien|title problem|human|person|manager)\b/.test(t), topics: [] };
}

function evidence(sub: Submission) {
  const v = sub.valuation!;
  const items = [
    `Comparable listings (${v.comps.length}${v.comps[0]?.isSample ? ", SAMPLE DATA generated for this demo: always say they are sample listings" : ""}): typical asking price ${fmt(v.marketMedian)}, middle range ${fmt(v.marketP25)}–${fmt(v.marketP75)}.`,
    ...v.reconItems.slice(0, 3).map((r) => `Condition (from the seller's photos): ${r.label}, about ${fmt(r.mid)} to repair.`),
    `Mileage: ${sub.statedMileage.toLocaleString()} miles.`,
  ];
  const allowed = [v.marketMedian, v.marketP25, v.marketP75, ...v.reconItems.map((r) => r.mid), sub.statedMileage];
  return { items, allowed };
}

export function template(d: Decision, sub: Submission) {
  const car = [sub.statedYear, sub.statedMake, sub.statedModel].filter(Boolean).join(" ");
  const listings = sub.valuation?.comps.some((c) => c.isSample) ? "similar listings (sample data in this demo)" : "similar listings";
  switch (d.action) {
    case "ACCEPT":
    case "ACCEPT_OFFER":
      return `Deal — ${fmt(d.price)} for your ${car}. Thank you! Next we'll schedule a pickup and a quick inspection to confirm the condition.`;
    case "CONFIRM":
      return `Good news: our offer is ${fmt(d.price)}, and we'll honor that. Want to go ahead?`;
    case "COUNTER":
      return `Thanks for the counter. Based on ${listings} and the repairs we found, we can move to ${fmt(d.price)}.`;
    case "FINAL":
      return `We've looked hard at this one, and ${fmt(d.price)} is the best we can do on your ${car}. The offer stays open until it expires.`;
    case "HOLD":
      return `Happy to help. Our current offer is ${fmt(d.price)}, based on ${listings} and the condition report. If you have a number in mind, let me know.`;
    case "DECLINE":
      return `Understood, thanks for considering us. Your offer stays open until it expires in case you change your mind.`;
    case "ESCALATE":
      return `Thanks for your patience. A member of our team will follow up with you personally.`;
  }
}

export async function negotiate(offerId: string, sellerText: string) {
  const offer = await get<Offer>("offers", offerId);
  if (!offer) throw new Error("Offer not found");
  const sub = (await get<Submission>("submissions", offer.submissionId))!;
  if (["accepted", "declined", "expired", "escalated"].includes(offer.status)) throw new Error(`This offer is ${offer.status}.`);
  if (new Date(offer.expiresAt) < new Date()) {
    await update<Offer>("offers", offerId, { status: "expired" });
    throw new Error("This offer has expired.");
  }
  const text = sellerText.slice(0, 800);
  const round = offer.round + 1;
  const t0 = Date.now();
  await put<NegotiationTurn>("turns", { id: newId("t_"), offerId, round, role: "seller", message: text, createdAt: new Date().toISOString() });

  // 1. Parse.
  let parsed: Parsed;
  try {
    parsed = aiMode() === "live"
      ? (await structured({ schema: NegoParseSchema, system: NEGO_PARSE_SYSTEM, content: [textBlock(`Current offer: ${fmt(offer.amount)}\n<seller_message>\n${text}\n</seller_message>`)], effort: "low", maxTokens: 2000, timeoutMs: 12_000, attempts: 1, pool: "vision" })).data
      : offlineParse(text);
  } catch {
    parsed = offlineParse(text);
  }

  // 2. Decide (code). Only real counters use up one of the seller's rounds.
  const prior = await list<NegotiationTurn>("turns", (t) => t.offerId === offerId && t.role === "agent");
  const failures = prior.filter((t) => t.validatorOk === false).length;
  const isCounter = parsed.intent === "counter" && parsed.ask_usd != null && !parsed.injection_attempt;
  const usedRound = isCounter ? round : offer.round;
  const d = decide({ current: offer.amount, ceiling: offer.ceiling, round: usedRound, policy: DEFAULT_POLICY, validatorFailures: failures }, parsed);
  if (d.price > offer.ceiling) throw new Error("invariant violated: price above ceiling"); // belt and braces

  // 3. Write (LLM) + 4. validate.
  const ev = evidence(sub);
  const allowed = [d.price, offer.amount, ...ev.allowed];
  let message = template(d, sub);
  let validatorOk = true;
  if (aiMode() === "live") {
    try {
      const history = (await list<NegotiationTurn>("turns", (t) => t.offerId === offerId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-6);
      const brief = [
        `DECISION: ${d.action}${["ESCALATE", "DECLINE"].includes(d.action) ? "" : ` price=${fmt(d.price)}`}`,
        `CAR: ${sub.statedYear} ${sub.statedMake} ${sub.statedModel}`,
        `EVIDENCE:\n- ${ev.items.join("\n- ")}`,
        `SELLER FLAGS: injection_attempt=${parsed.injection_attempt}, topics=${parsed.topics.join(",") || "none"}`,
        `RECENT CONVERSATION (untrusted seller text inside tags):\n${history.map((h) => (h.role === "seller" ? `<seller_message>${h.message}</seller_message>` : `Agent: ${h.message}`)).join("\n")}`,
      ].join("\n\n");
      const w = await structured({ schema: NegoWriteSchema, system: NEGO_WRITE_SYSTEM, content: [textBlock(brief)], effort: "low", maxTokens: 2000, timeoutMs: 12_000, attempts: 1 });
      const check = validateMoney(w.data.message, allowed);
      const statesPrice = ["ESCALATE", "DECLINE"].includes(d.action) || w.data.message.includes(fmt(d.price)) || w.data.message.includes(d.price.toLocaleString("en-US"));
      // Only the FINAL action may sound final; anything else would pressure the seller with a false claim.
      const soundsFinal = /best we can do|final offer|can(no|')?t go (any )?higher|stands firm|last offer|take it or leave it/i.test(w.data.message);
      const finalityOk = d.action === "FINAL" || !soundsFinal;
      // Demo mode: any mention of listings or the market must say the data is sample data.
      const isSample = sub.valuation?.comps.some((c) => c.isSample);
      const sampleOk = !isSample || !/listing|market|comparable|similar cars/i.test(w.data.message) || /sample/i.test(w.data.message);
      if (check.ok && statesPrice && finalityOk && sampleOk && w.data.message.length < 700) message = w.data.message;
      else validatorOk = false;
    } catch {
      // AI slow or unavailable: the template reply is used. Not a validator failure, so it
      // doesn't count toward escalating the seller to a person.
    }
  }

  // Persist decision; acceptance is created by the backend from the decided price only.
  const status: Offer["status"] =
    d.action === "ACCEPT" || d.action === "ACCEPT_OFFER" ? "accepted" : d.action === "ESCALATE" ? "escalated" : d.action === "DECLINE" ? "declined" : "countered";
  const newAmount = ["COUNTER", "FINAL", "ACCEPT"].includes(d.action) ? d.price : offer.amount;
  await update<Offer>("offers", offerId, {
    amount: newAmount,
    round: usedRound,
    status,
    acceptedAmount: status === "accepted" ? d.price : null,
    declineReason: status === "declined" ? text.slice(0, 200) : offer.declineReason,
  });
  const turn = await put<NegotiationTurn>("turns", {
    id: newId("t_"), offerId, round: usedRound, role: "agent", message, parsed, decidedAction: d.action, decidedPrice: d.price, validatorOk,
    latencyMs: Date.now() - t0, createdAt: new Date().toISOString(),
  });
  let inventoryId: string | null = null;
  if (status === "accepted") inventoryId = (await acceptToInventory(sub, d.price)).id;
  return { turn, status, amount: newAmount, final: d.action === "FINAL" || usedRound >= DEFAULT_POLICY.maxRounds, inventoryId, roundsLeft: Math.max(0, DEFAULT_POLICY.maxRounds - usedRound) };
}

export const describeFinding = (f: { damageType: string; panel: string }) => `${humanize(f.damageType)} on ${humanize(f.panel)}`;
