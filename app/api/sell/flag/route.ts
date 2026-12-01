// "I disagree with this finding": recorded for the team; it never changes the price by itself.
import { z } from "zod/v4";
import { fail, json } from "@/lib/server";
import { get, update } from "@/lib/store";
import type { Submission } from "@/lib/types";

const Body = z.object({ submissionId: z.string().max(40), findingId: z.string().max(40), note: z.string().max(300).default("") });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail("Pick a finding to flag.");
  const sub = await get<Submission>("submissions", p.data.submissionId);
  if (!sub || !sub.findings.some((f) => f.id === p.data.findingId)) return fail("That finding isn't on this report.", 404);
  const flags = [...(sub.flags ?? []).filter((f) => f.findingId !== p.data.findingId), { findingId: p.data.findingId, note: p.data.note.trim(), createdAt: new Date().toISOString() }];
  await update<Submission>("submissions", sub.id, { flags });
  return json({ ok: true, flags });
}
