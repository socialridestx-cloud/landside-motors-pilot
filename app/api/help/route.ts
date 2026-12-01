import { help } from "@/lib/ai/help";
import { checkLimits, fail, json } from "@/lib/server";

export const maxDuration = 60;

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const question = String(b?.question ?? "").trim();
  if (!question) return fail("Ask a question first.");
  const limit = await checkLimits(req, "chat");
  if (limit) return fail(limit, 429);
  try {
    const history = Array.isArray(b?.history) ? b.history.filter((h: { role?: string; text?: unknown }) => (h.role === "user" || h.role === "assistant") && typeof h.text === "string").slice(-6) : [];
    return json(await help({ question, history, page: String(b?.page ?? ""), carId: b?.carId ? String(b.carId) : null, sessionId: String(b?.sessionId ?? "anon").slice(0, 40) }));
  } catch {
    return fail("The assistant is having trouble right now. Please try again.", 502);
  }
}
