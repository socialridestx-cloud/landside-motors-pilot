// Storage layer with two backends behind the same functions:
// - Upstash Redis (used when UPSTASH_REDIS_REST_URL or KV_REST_API_URL is set, e.g. on Vercel):
//   one hash per collection (field = document id), photos as base64 strings.
// - Local files (development): .data/<collection>/<id>.json and .data/photos/*.
import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Redis } from "@upstash/redis";

type Coll = "submissions" | "photos" | "offers" | "turns" | "inventory" | "orders" | "chat" | "feedback" | "events";
const SAFE_ID = /^[A-Za-z0-9_:.-]+$/;
export const newId = (prefix = "") => prefix + crypto.randomUUID().replace(/-/g, "").slice(0, 16);

let redis: Redis | null | undefined;
function kv(): Redis | null {
  if (redis !== undefined) return redis;
  // LM_STORE=files forces local JSON files (tests, and local runs that must not touch the live database).
  if (process.env.LM_STORE === "files") return (redis = null);
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
  return redis;
}
export const storeBackend = () => (kv() ? "redis" : "files");
// Preview deployments share the production Redis database, so they use their own key prefix.
const NS = process.env.LM_NAMESPACE || (process.env.VERCEL_ENV === "preview" ? "lmp" : "lm");
const H = (c: Coll) => `${NS}:${c}`;

// ── Redis backend ───────────────────────────────────────────────
const r = {
  async get<T>(c: Coll, id: string): Promise<T | null> {
    const s = (await kv()!.hget(H(c), id)) as string | null;
    return s ? (JSON.parse(s) as T) : null;
  },
  async put(c: Coll, id: string, doc: unknown) {
    await kv()!.hset(H(c), { [id]: JSON.stringify(doc) });
  },
  async del(c: Coll, id: string) {
    await kv()!.hdel(H(c), id);
  },
  async list<T>(c: Coll): Promise<T[]> {
    // With automatic deserialization off, HGETALL comes back as [field, value, field, value, …].
    const raw = (await kv()!.hgetall(H(c))) as unknown;
    const values: string[] = Array.isArray(raw) ? raw.filter((_, i) => i % 2 === 1) : Object.values((raw ?? {}) as Record<string, string>);
    return values.map((s) => JSON.parse(s) as T);
  },
};

// ── File backend ────────────────────────────────────────────────
// On Vercel without Redis, only /tmp is writable (and temporary): keeps the site up until Redis is connected.
const ROOT = process.env.DATA_DIR || (process.env.VERCEL ? "/tmp/lm-data" : path.join(process.cwd(), ".data"));
const PHOTO_DIR = path.join(ROOT, "photos");
const dir = (c: Coll) => path.join(ROOT, c);
const docPath = (c: Coll, id: string) => path.join(dir(c), `${id}.json`);
async function writeAtomic(file: string, doc: unknown) {
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(doc));
  await fs.rename(tmp, file);
}
const f = {
  async get<T>(c: Coll, id: string): Promise<T | null> {
    try {
      return JSON.parse(await fs.readFile(docPath(c, id), "utf8")) as T;
    } catch {
      return null;
    }
  },
  async put(c: Coll, id: string, doc: unknown) {
    await fs.mkdir(dir(c), { recursive: true });
    await writeAtomic(docPath(c, id), doc);
  },
  async del(c: Coll, id: string) {
    await fs.rm(docPath(c, id), { force: true });
  },
  async list<T>(c: Coll): Promise<T[]> {
    await fs.mkdir(dir(c), { recursive: true });
    const names = (await fs.readdir(dir(c))).filter((n) => n.endsWith(".json"));
    const docs = await Promise.all(names.map(async (n) => { try { return JSON.parse(await fs.readFile(path.join(dir(c), n), "utf8")) as T; } catch { return null; } }));
    return docs.filter((d): d is Awaited<T> => d != null) as T[];
  },
};

// ── Public API ──────────────────────────────────────────────────
function check(id: string) {
  if (!SAFE_ID.test(id)) throw new Error("bad id");
}
export async function get<T>(c: Coll, id: string): Promise<T | null> {
  if (!SAFE_ID.test(id)) return null;
  return kv() ? r.get<T>(c, id) : f.get<T>(c, id);
}
export async function put<T extends { id: string }>(c: Coll, doc: T): Promise<T> {
  check(doc.id);
  await (kv() ? r.put(c, doc.id, doc) : f.put(c, doc.id, doc));
  return doc;
}
export async function update<T>(c: Coll, id: string, patch: Partial<T>): Promise<T> {
  const cur = await get<T>(c, id);
  if (!cur) throw new Error(`${c}/${id} not found`);
  const next = { ...cur, ...patch };
  await (kv() ? r.put(c, id, next) : f.put(c, id, next));
  return next;
}
export async function del(c: Coll, id: string) {
  check(id);
  await (kv() ? r.del(c, id) : f.del(c, id));
}
export async function list<T>(c: Coll, filter?: (d: T) => boolean): Promise<T[]> {
  const all = kv() ? await r.list<T>(c) : await f.list<T>(c);
  return filter ? all.filter(filter) : all;
}

const PHOTO_NAME = /^[a-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
/** Seller photos expire after PHOTO_TTL unless the car is bought (keepPhoto). Expiry is Redis-only. */
export const PHOTO_TTL_DAYS = 7;
export async function savePhoto(id: string, bytes: Buffer, ext = "jpg") {
  const name = `${id}.${ext}`;
  if (kv()) await kv()!.set(`${NS}:img:${name}`, bytes.toString("base64"), { ex: PHOTO_TTL_DAYS * 86400 });
  else {
    await fs.mkdir(PHOTO_DIR, { recursive: true });
    await fs.writeFile(path.join(PHOTO_DIR, name), bytes);
  }
  return name;
}
export async function readPhoto(name: string): Promise<Buffer | null> {
  if (!PHOTO_NAME.test(name)) return null;
  if (kv()) {
    const s = (await kv()!.get(`${NS}:img:${name}`)) as string | null;
    return s ? Buffer.from(s, "base64") : null;
  }
  try {
    return await fs.readFile(path.join(PHOTO_DIR, name));
  } catch {
    return null;
  }
}

/** Stored images that never expire (e.g. approved listing art). */
export async function saveAsset(id: string, bytes: Buffer, ext = "png") {
  const name = `${id}.${ext}`;
  if (!PHOTO_NAME.test(name)) throw new Error("bad asset name");
  if (kv()) await kv()!.set(`${NS}:img:${name}`, bytes.toString("base64"));
  else {
    await fs.mkdir(PHOTO_DIR, { recursive: true });
    await fs.writeFile(path.join(PHOTO_DIR, name), bytes);
  }
  return name;
}
export async function keepPhoto(name: string) {
  if (PHOTO_NAME.test(name) && kv()) await kv()!.persist(`${NS}:img:${name}`);
}
export async function deletePhoto(name: string) {
  if (!PHOTO_NAME.test(name)) return;
  if (kv()) await kv()!.del(`${NS}:img:${name}`);
  else await fs.rm(path.join(PHOTO_DIR, name), { force: true });
}

/** Counters for rate limiting and the daily spend cap (auto-expire after 2 days in Redis). */
export async function bump(key: string, by = 1) {
  const id = key.replace(/[^A-Za-z0-9_:.-]/g, "_");
  if (kv()) {
    const n = await kv()!.incrby(`${NS}:ev:${id}`, by);
    if (n === by) await kv()!.expire(`${NS}:ev:${id}`, 172800);
    return n;
  }
  const cur = (await f.get<{ id: string; n: number }>("events", id))?.n ?? 0;
  await f.put("events", id, { id, n: cur + by });
  return cur + by;
}
export async function count(key: string) {
  const id = key.replace(/[^A-Za-z0-9_:.-]/g, "_");
  if (kv()) return Number((await kv()!.get(`${NS}:ev:${id}`)) ?? 0);
  return (await f.get<{ id: string; n: number }>("events", id))?.n ?? 0;
}
