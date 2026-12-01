// Checks which Gemini image models this API key can use (prints status only, never the key).
// Usage: node --env-file=.env.local scripts/probe-image-models.mjs
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const candidates = ["gemini-3.1-flash-lite-image", "gemini-2.5-flash-image", "gemini-3.1-flash-image", "gemini-3-pro-image", "gemini-2.5-flash-image-preview", "gemini-2.0-flash-preview-image-generation"];
try {
  const names = [];
  for await (const m of await ai.models.list({ config: { pageSize: 200 } })) if (/image/i.test(m.name ?? "")) names.push(m.name);
  console.log("listed image models:", names.join(", ") || "none");
} catch (e) {
  console.log("model list unavailable:", e.status ?? "", String(e.message).slice(0, 100));
}
for (const model of candidates) {
  try {
    const r = await ai.models.generateContent({ model, contents: "Studio photo of a white compact SUV, front three-quarter view, grey background.", config: { responseModalities: ["IMAGE", "TEXT"] } });
    const img = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    console.log(model, img ? `OK image ${img.inlineData.mimeType}` : "OK but no image returned");
  } catch (e) {
    console.log(model, "ERR", e.status ?? "", String(e.message).replace(/\s+/g, " ").slice(0, 140));
  }
}
