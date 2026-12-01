import { cookies } from "next/headers";
import { adminToken, checkPass } from "@/lib/admin";
import { clientIp, fail, json } from "@/lib/server";
import { bump, count } from "@/lib/store";

// Lockout: 5 wrong passcodes per connection per 15 minutes, and 40 per day across the whole site
// (so guessing from many addresses doesn't work either).
const MAX_PER_IP = 5, MAX_SITE_PER_DAY = 40;

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (b?.logout) {
    (await cookies()).set("lm_admin", "", { path: "/", maxAge: 0 });
    return json({ ok: true });
  }
  const win = Math.floor(Date.now() / (15 * 60 * 1000));
  const ipKey = `adminfail:${clientIp(req)}:${win}`, siteKey = `adminfail:all:${new Date().toISOString().slice(0, 10)}`;
  if ((await count(ipKey)) >= MAX_PER_IP) return fail("Too many wrong passcodes. Try again in 15 minutes.", 429);
  if ((await count(siteKey)) >= MAX_SITE_PER_DAY) return fail("Team login is locked for today after too many wrong passcodes.", 429);
  if (!checkPass(String(b?.passcode ?? ""))) {
    await bump(ipKey);
    await bump(siteKey);
    return fail("Wrong passcode.", 401);
  }
  (await cookies()).set("lm_admin", adminToken(), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
  return json({ ok: true });
}
