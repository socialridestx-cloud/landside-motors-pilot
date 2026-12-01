import { cookies } from "next/headers";
import crypto from "node:crypto";

// On the public site the passcode must come from the environment; the built-in one only works locally.
const pass = () => process.env.ADMIN_PASSCODE || (process.env.VERCEL ? null : "landside-demo");
export const adminToken = () => crypto.createHash("sha256").update("lm:" + (pass() ?? crypto.randomUUID())).digest("hex").slice(0, 32);
export async function isAdmin() {
  if (!pass()) return false;
  const v = (await cookies()).get("lm_admin")?.value ?? "";
  const t = adminToken();
  return v.length === t.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(t));
}
export function checkPass(p: string) {
  const want = pass();
  if (!want) return false;
  const a = crypto.createHash("sha256").update(p).digest(), b = crypto.createHash("sha256").update(want).digest();
  return crypto.timingSafeEqual(a, b);
}
