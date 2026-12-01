// What the sell page may offer: whether visitors can upload their own photos, and who receives them.
import { uploadMode } from "@/lib/server";
import { aiMode, GEMINI_VISION_MODELS, provider } from "@/lib/ai/client";

export async function GET() {
  return Response.json({ uploads: uploadMode(), aiMode: aiMode(), provider: provider(), visionModel: provider() === "gemini" ? GEMINI_VISION_MODELS[0] : null });
}
