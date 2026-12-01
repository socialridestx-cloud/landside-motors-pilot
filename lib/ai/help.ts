// Help agent: retrieve knowledge-base chunks (BM25), pass them as citable documents, and give the
// model read-only inventory tools. Answers carry citations; unanswerable questions get a clear "not in our info".
import MiniSearch from "minisearch";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { aiMode, claude, CLAUDE_MODEL as MODEL, FALLBACK_BETA, geminiGenerate, jsonSchemaOf, provider, textBlock } from "./client";
import { HELP_SYSTEM } from "./prompts";
import { KB_CHUNKS } from "../kb/docs";
import { get, list, newId, put } from "../store";
import { isListed, type ChatLog, type InventoryCar } from "../types";

type Chunk = (typeof KB_CHUNKS)[number];
let index: MiniSearch<Chunk> | null = null;
function idx() {
  if (index) return index;
  index = new MiniSearch<Chunk>({
    fields: ["title", "heading", "text"],
    storeFields: ["id"],
    searchOptions: { boost: { heading: 2, title: 1.5 }, fuzzy: 0.2, prefix: true },
  });
  index.addAll(KB_CHUNKS);
  return index;
}

export function retrieve(q: string, k = 5) {
  const hits = idx().search(q, { combineWith: "OR" }).slice(0, k);
  return hits.map((h) => ({ chunk: KB_CHUNKS.find((c) => c.id === h.id)!, score: h.score }));
}

const pub = (c: InventoryCar) => ({
  id: c.id, year: c.year, make: c.make, model: c.model, trim: c.trim, body: c.body, miles: c.miles, color: c.color, price: c.price,
  status: c.status, condition_grade: c.grade, drive: c.drive, findings: c.findings.length, recalls: c.recalls.length, url: `/cars/${c.id}`,
});

async function searchInventory(f: { make?: string | null; model?: string | null; body?: string | null; price_max?: number | null; miles_max?: number | null; year_min?: number | null }) {
  const cars = await list<InventoryCar>("inventory", isListed);
  const has = (a: string, b?: string | null) => !b || a.toLowerCase().includes(b.toLowerCase());
  return cars
    .filter((c) => has(c.make, f.make) && has(c.model, f.model) && (!f.body || has(c.body, f.body)) && (!f.price_max || c.price <= f.price_max) && (!f.miles_max || c.miles <= f.miles_max) && (!f.year_min || c.year >= f.year_min))
    .slice(0, 5)
    .map(pub);
}

const TOOLS: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "search_inventory",
    description: "Search the cars currently for sale. Use for any question about what is in stock, prices or availability. All filters optional; pass null to skip one.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["make", "model", "body", "price_max", "miles_max", "year_min"],
      properties: {
        make: { type: ["string", "null"] }, model: { type: ["string", "null"] }, body: { type: ["string", "null"], description: "e.g. SUV, sedan, pickup" },
        price_max: { type: ["integer", "null"] }, miles_max: { type: ["integer", "null"] }, year_min: { type: ["integer", "null"] },
      },
    },
  },
  {
    name: "get_car",
    description: "Get full details for one car by its inventory id (from search_inventory or the page the user is on): specs, price, condition findings, recalls.",
    strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["inventory_id"], properties: { inventory_id: { type: "string" } } },
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool input is validated against the tool schema
async function runTool(name: string, input: any) {
  if (name === "search_inventory") return { results: await searchInventory(input) };
  if (name === "get_car") {
    const c = await get<InventoryCar>("inventory", String(input.inventory_id));
    if (!c) return { error: "No car with that id." };
    return { ...pub(c), engine: c.engine, findings: c.findings.map((f) => ({ panel: f.panel, type: f.damageType, severity: f.severity, note: f.description })), recalls: c.recalls.map((r) => r.component), photos_are_model_photos: c.photoIsModel };
  }
  return { error: "Unknown tool" };
}

export type HelpAnswer = { text: string; parts: { text: string; cites: number[] }[]; sources: { n: number; title: string; heading: string; url: string | null; official: boolean }[]; tools: string[]; refused: boolean; mode: "live" | "offline" };

export async function help(opts: { question: string; history: { role: "user" | "assistant"; text: string }[]; page?: string; carId?: string | null; sessionId: string }): Promise<HelpAnswer> {
  const t0 = Date.now();
  const q = opts.question.slice(0, 600);
  const hits = retrieve(q);
  const strong = hits.filter((h) => h.score >= 3);
  let ans: HelpAnswer;

  if (aiMode() !== "live") {
    ans = strong.length
      ? { text: strong[0].chunk.text, parts: [{ text: strong[0].chunk.text, cites: [1] }], sources: [{ n: 1, title: strong[0].chunk.title, heading: strong[0].chunk.heading, url: strong[0].chunk.url, official: strong[0].chunk.official }], tools: [], refused: false, mode: "offline" }
      : { text: "I don't have that in our information. Ask me about selling, offers, pricing, buying, or Texas title transfers.", parts: [], sources: [], tools: [], refused: true, mode: "offline" };
  } else if (provider() === "gemini") {
    ans = await geminiHelp(q, hits.map((h) => h.chunk), opts);
  } else {
    const docs = hits.map((h) => h.chunk);
    const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = docs.map((c) => ({
      type: "document",
      source: { type: "text", media_type: "text/plain", data: c.text },
      title: `${c.title}: ${c.heading}`,
      citations: { enabled: true },
    }));
    const ctx = [opts.page ? `User is on page: ${opts.page}` : "", opts.carId ? `User is viewing car with inventory_id ${opts.carId}` : ""].filter(Boolean).join("\n");
    content.push({ type: "text", text: `${ctx ? ctx + "\n\n" : ""}Question: ${q}` });
    const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
      ...opts.history.slice(-6).map((h) => ({ role: h.role, content: h.text })),
      { role: "user", content },
    ];
    const tools: string[] = [];
    let final: Anthropic.Beta.Messages.BetaMessage | null = null;
    for (let i = 0; i < 4; i++) {
      const resp = await claude().beta.messages.create({
        model: MODEL, max_tokens: 4000, betas: [FALLBACK_BETA], fallbacks: "default",
        system: [{ type: "text", text: HELP_SYSTEM, cache_control: { type: "ephemeral" } }],
        output_config: { effort: "low" }, tools: TOOLS, messages,
      });
      if (resp.stop_reason !== "tool_use") { final = resp; break; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- SDK block shapes differ by version; validated at runtime
      messages.push({ role: "assistant", content: resp.content as any });
      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const b of resp.content) {
        if (b.type !== "tool_use") continue;
        tools.push(b.name);
        const out = await runTool(b.name, b.input).catch((e) => ({ error: String(e) }));
        results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out) });
      }
      messages.push({ role: "user", content: results });
    }
    const usedDocs = new Map<number, number>();
    const parts: HelpAnswer["parts"] = [];
    if (final && final.stop_reason !== "refusal") {
      for (const b of final.content) {
        if (b.type !== "text") continue;
        const cites: number[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- SDK block shapes differ by version; validated at runtime
        for (const c of (b as any).citations ?? []) {
          const di = c.document_index as number;
          if (!usedDocs.has(di)) usedDocs.set(di, usedDocs.size + 1);
          const n = usedDocs.get(di)!;
          if (!cites.includes(n)) cites.push(n);
        }
        parts.push({ text: b.text, cites });
      }
    }
    const text = parts.map((p) => p.text).join("").trim() || "Sorry, I couldn't answer that. Please try rephrasing, or ask for a person.";
    ans = {
      text,
      parts,
      sources: [...usedDocs.entries()].map(([di, n]) => ({ n, title: docs[di].title, heading: docs[di].heading, url: docs[di].url, official: docs[di].official })).sort((a, b) => a.n - b.n),
      tools,
      refused: /don't have that in our information/i.test(text),
      mode: "live",
    };
  }
  await put<ChatLog>("chat", { id: newId("h_"), sessionId: opts.sessionId, page: opts.page ?? "", question: q, answer: ans.text, citations: ans.sources, toolCalls: ans.tools, refused: ans.refused, latencyMs: Date.now() - t0, createdAt: new Date().toISOString() });
  return ans;
}

const HelpOut = z.object({
  answered: z.boolean(),
  parts: z.array(z.object({ text: z.string(), sources: z.array(z.number().int()) })),
});

/** Gemini path: retrieved policy sections + a live inventory snapshot as numbered documents.
 *  The model answers in JSON with source numbers, which we check against the documents we sent.
 *  (Inventory is small, so the whole current list is passed instead of a tool call.) */
async function geminiHelp(q: string, chunks: Chunk[], opts: { history: { role: "user" | "assistant"; text: string }[]; page?: string; carId?: string | null }): Promise<HelpAnswer> {
  const cars = (await list<InventoryCar>("inventory", isListed)).slice(0, 25);
  const viewing = opts.carId ? cars.find((c) => c.id === opts.carId) : null;
  const inv = cars
    .map((c) => {
      const f = c.findings.length ? ` (${c.findings.map((x) => `${x.damageType} on ${x.panel}, severity ${x.severity}`).join("; ")})` : "";
      return `- id ${c.id}: ${c.year} ${c.make} ${c.model}${c.trim ? " " + c.trim : ""}, ${c.body}, ${c.miles.toLocaleString()} mi, ${c.color}, price $${c.price.toLocaleString()}, status ${c.status}, condition grade ${c.grade ?? "n/a"}, ${c.findings.length} condition findings${f}, ${c.recalls.length} model-year recalls, ${c.photoIsModel ? "photos are representative model photos" : "real seller photos"}, page /cars/${c.id}`;
    })
    .join("\n");
  const docs = [
    ...chunks.map((c) => ({ heading: c.heading, docTitle: c.title, url: c.url, official: c.official, text: c.text })),
    { heading: "Cars for sale now", docTitle: "Live inventory", url: "/inventory" as string | null, official: false, text: inv || "No cars are listed right now." },
  ];
  const system = `${HELP_SYSTEM}

You receive numbered DOCUMENTS. Answer in JSON:
- answered: false if the documents don't contain the answer (then give one part saying "I don't have that in our information." and suggest contacting the team, with an empty sources list).
- parts: the answer split into short sentences or list items; each part lists the document numbers it relies on in "sources". Every factual part must have at least one source. When listing several cars or steps, make each item its own part starting with "- ", after one short lead-in part.
Inventory questions must be answered only from the "Live inventory" document.`;
  const body = [
    ...opts.history.slice(-6).map((h) => `${h.role === "user" ? "Earlier question" : "Earlier answer"}: ${h.text}`),
    "DOCUMENTS:",
    ...docs.map((d, i) => `[${i + 1}] ${d.docTitle}: ${d.heading}\n${d.text}`),
    opts.page ? `User is on page: ${opts.page}` : "",
    viewing ? `User is viewing the car with id ${viewing.id} (${viewing.year} ${viewing.make} ${viewing.model}).` : "",
    `Question: ${q}`,
  ].filter(Boolean).join("\n\n");
  const r = await geminiGenerate({ system, parts: [textBlock(body)], schema: jsonSchemaOf(HelpOut), maxTokens: 2048, thinking: "low", timeoutMs: 20_000 });
  let out: z.infer<typeof HelpOut>;
  try {
    out = HelpOut.parse(JSON.parse(r.text));
  } catch {
    return { text: "Sorry, I couldn't answer that. Please try rephrasing, or ask for a person.", parts: [], sources: [], tools: [], refused: true, mode: "live" };
  }
  const used = new Map<number, number>();
  const parts = out.parts.map((p) => {
    const cites: number[] = [];
    for (const s of p.sources) {
      if (s < 1 || s > docs.length) continue; // drop citations to documents we never sent
      if (!used.has(s)) used.set(s, used.size + 1);
      const n = used.get(s)!;
      if (!cites.includes(n)) cites.push(n);
    }
    return { text: p.text.trim() + " ", cites };
  });
  const text = parts.map((p) => p.text).join("").trim() || "I don't have that in our information.";
  return {
    text,
    parts,
    sources: [...used.entries()].map(([d, n]) => ({ n, title: docs[d - 1].docTitle, heading: docs[d - 1].heading, url: docs[d - 1].url, official: docs[d - 1].official })).sort((a, b) => a.n - b.n),
    tools: ["inventory_snapshot"],
    refused: !out.answered,
    mode: "live",
  };
}
