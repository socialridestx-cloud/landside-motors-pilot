// Provider-neutral model access. Gemini (free tier) when GEMINI_API_KEY is set, Claude when
// ANTHROPIC_API_KEY is set, otherwise a clearly labeled offline mode. Prompts, schemas,
// validation and all money logic are shared; only the transport differs.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod/v4";

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
// Free-tier quotas are per model per day (checked in AI Studio, Nov 2026: Flash = 20/day,
// Flash Lite = 500/day each). Photos go to one Flash Lite model, text jobs to the other, and each
// falls back to the other when its quota runs out.
export const GEMINI_VISION_MODELS = [process.env.GEMINI_VISION_MODEL || "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
export const GEMINI_TEXT_MODELS = [process.env.GEMINI_TEXT_MODEL || "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
export const GEMINI_MODEL = GEMINI_VISION_MODELS[0];
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export type Provider = "gemini" | "claude" | null;
export function provider(): Provider {
  const pref = process.env.AI_PROVIDER;
  if (pref === "claude" && process.env.ANTHROPIC_API_KEY) return "claude";
  if (pref === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  return null;
}
export function aiMode(): "live" | "offline" {
  return provider() ? "live" : "offline";
}
export function modelName() {
  const p = provider();
  return p === "gemini" ? GEMINI_MODEL : p === "claude" ? CLAUDE_MODEL : "offline";
}

let anthropic: Anthropic | null = null;
export function claude() {
  if (!anthropic) anthropic = new Anthropic({ maxRetries: 2, timeout: 90_000 });
  return anthropic;
}
let google: GoogleGenAI | null = null;
export function gemini() {
  if (!google) google = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return google;
}

export class AiError extends Error {
  constructor(message: string, public kind: "refusal" | "invalid" | "api" | "rate_limit") {
    super(message);
  }
}

/** Neutral content parts, converted per provider. */
export type Part = { type: "text"; text: string } | { type: "image"; b64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };
export const textBlock = (text: string): Part => ({ type: "text", text });
export const imageBlock = (b64: string, mediaType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg"): Part => ({ type: "image", b64, mediaType });

const toClaude = (parts: Part[]): Anthropic.Beta.Messages.BetaContentBlockParam[] =>
  parts.map((p) => (p.type === "text" ? { type: "text", text: p.text } : { type: "image", source: { type: "base64", media_type: p.mediaType, data: p.b64 } }));
const toGemini = (parts: Part[]) => parts.map((p) => (p.type === "text" ? { text: p.text } : { inlineData: { mimeType: p.mediaType, data: p.b64 } }));

/** JSON Schema for Gemini's responseJsonSchema (drop the $schema marker). */
export function jsonSchemaOf(schema: z.ZodType) {
  const js = z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(clean);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "$schema") continue;
      // .int() adds ±2^53 bounds; they carry no meaning and some validators reject them.
      if ((k === "minimum" || k === "maximum") && typeof v === "number" && Math.abs(v) >= Number.MAX_SAFE_INTEGER) continue;
      out[k] = clean(v);
    }
    return out;
  };
  return clean(js) as Record<string, unknown>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gemini call with backoff on free-tier rate limits (429) and overload (503). */
export async function geminiGenerate(opts: { system: string; parts: Part[]; schema?: Record<string, unknown>; maxTokens?: number; thinking?: "low" | "medium"; timeoutMs?: number; pool?: "vision" | "text" }) {
  const delays = [2500, 6000];
  const deadline = Date.now() + (opts.timeoutMs ?? 30_000) * 1.6;
  const usesVisionPool = opts.pool ? opts.pool === "vision" : opts.parts.some((p) => p.type === "image");
  const models = [...new Set(usesVisionPool ? GEMINI_VISION_MODELS : GEMINI_TEXT_MODELS)];
  let m = 0;
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await gemini().models.generateContent({
        model: models[m],
        contents: [{ role: "user", parts: toGemini(opts.parts) }],
        config: {
          httpOptions: { timeout: opts.timeoutMs ?? 30_000 },
          systemInstruction: opts.system,
          maxOutputTokens: opts.maxTokens ?? 8192,
          temperature: 0.2,
          ...(opts.schema ? { responseMimeType: "application/json", responseJsonSchema: opts.schema } : {}),
          ...(opts.thinking === "low" ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
        },
      });
      const fb = r.promptFeedback?.blockReason;
      if (fb) throw new AiError(`The AI declined this input (${fb}).`, "refusal");
      const finish = r.candidates?.[0]?.finishReason;
      if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT") throw new AiError("The AI declined this input.", "refusal");
      return { text: r.text ?? "", usage: { input: r.usageMetadata?.promptTokenCount ?? 0, output: r.usageMetadata?.candidatesTokenCount ?? 0, cacheRead: r.usageMetadata?.cachedContentTokenCount ?? 0 } };
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const msg = e instanceof Error ? `${e.name} ${e.message}` : "";
      if (/abort|timed? ?out|deadline/i.test(msg)) throw new AiError("The AI took too long to respond.", "api");
      // Daily quota used up on this model: switch to the next model right away.
      if (status === 429 && /per ?day|PerDay/i.test(msg) && m < models.length - 1) {
        m++;
        attempt--;
        continue;
      }
      if (status === 404 && m < models.length - 1) { m++; attempt--; continue; }
      if ((status === 429 || status === 503 || status === 500) && attempt < delays.length && Date.now() + delays[attempt] < deadline) {
        console.warn(`[gemini] ${models[m]} status ${status}; retry in ${delays[attempt]} ms`);
        await sleep(delays[attempt]);
        continue;
      }
      if (status === 429) throw new AiError("The free AI quota is busy right now. Please try again in a minute.", "rate_limit");
      if (e instanceof AiError) throw e;
      throw new AiError(e instanceof Error ? e.message : "AI call failed", "api");
    }
  }
}

/**
 * One structured call: frozen system prompt, JSON output constrained by the schema, re-validated
 * with Zod, one retry on invalid output, refusal-aware.
 */
export async function structured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  content: Part[];
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  timeoutMs?: number;
  pool?: "vision" | "text";
  attempts?: number;
}): Promise<{ data: z.infer<S>; ms: number; usage: { input: number; output: number; cacheRead: number } }> {
  const t0 = Date.now();
  const p = provider();
  if (!p) throw new AiError("AI is not configured.", "api");
  let lastErr: unknown;
  for (let attempt = 0; attempt < (opts.attempts ?? 2); attempt++) {
    try {
      if (p === "gemini") {
        const r = await geminiGenerate({ system: opts.system, parts: opts.content, schema: jsonSchemaOf(opts.schema), maxTokens: opts.maxTokens, thinking: opts.effort === "low" ? "low" : "medium", timeoutMs: opts.timeoutMs, pool: opts.pool });
        let parsed: unknown;
        try { parsed = JSON.parse(r.text); } catch { throw new AiError("The AI returned malformed JSON.", "invalid"); }
        const checked = opts.schema.safeParse(parsed);
        if (!checked.success) throw new AiError(`Invalid AI output: ${checked.error.message.slice(0, 200)}`, "invalid");
        return { data: checked.data, ms: Date.now() - t0, usage: r.usage };
      }
      const resp = await claude().beta.messages.parse({
        model: CLAUDE_MODEL,
        max_tokens: opts.maxTokens ?? 8000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: toClaude(opts.content) }],
        output_config: { effort: opts.effort ?? "medium", format: zodOutputFormat(opts.schema) },
      });
      if (resp.stop_reason === "refusal") throw new AiError("The AI declined to analyze this input.", "refusal");
      if (resp.stop_reason === "max_tokens") throw new AiError("The AI response was cut off.", "invalid");
      const checked = opts.schema.safeParse(resp.parsed_output);
      if (!checked.success) throw new AiError(`Invalid AI output: ${checked.error.message.slice(0, 200)}`, "invalid");
      return {
        data: checked.data,
        ms: Date.now() - t0,
        usage: { input: resp.usage.input_tokens, output: resp.usage.output_tokens, cacheRead: resp.usage.cache_read_input_tokens ?? 0 },
      };
    } catch (e) {
      lastErr = e;
      if (e instanceof AiError && (e.kind === "refusal" || e.kind === "rate_limit")) break;
      if (e instanceof Anthropic.BadRequestError || e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) break;
    }
  }
  if (lastErr instanceof AiError) throw lastErr;
  throw new AiError(lastErr instanceof Error ? lastErr.message : "AI call failed", "api");
}
