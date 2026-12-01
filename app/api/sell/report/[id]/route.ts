import { fail, json, sellerView } from "@/lib/server";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const v = await sellerView(id);
  return v ? json(v) : fail("Not found", 404);
}
