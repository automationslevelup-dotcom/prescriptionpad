import path from "path";
import { fs } from "./demo";
import { getMongoClient, getRawMongoClient, getDbName, hasMongo } from "./mongodb";

/**
 * Tiny key → JSON document store used by the new multi-tenant pieces.
 *  - scope "tenant":   the current astrologer's own data (per-tenant database / data folder)
 *  - scope "platform": shared data about all astrologers (owner side)
 * MongoDB when configured, otherwise JSON files (same pattern as the rest of the app).
 * Writes go through kvUpdate(): a read-modify-write that retries on conflict (Mongo `rev`)
 * and is serialised within one server process (files).
 */
export type Scope = "tenant" | "platform";

const safe = (n: string) => n.replace(/[^a-zA-Z0-9_-]/g, "_");
const dataDir = (scope: Scope) => (scope === "platform" ? path.join(process.cwd(), "data", "_platform") : path.join(process.cwd(), "data"));
const fileFor = (name: string, scope: Scope) => path.join(dataDir(scope), `kv_${safe(name)}.json`);

type Doc<T> = { _id: string; value: T; rev: number };

async function coll<T>(scope: Scope) {
  if (scope === "platform") {
    const c = await getRawMongoClient();
    return c.db(`${getDbName()}_platform`).collection<Doc<T>>("kv");
  }
  const c = await getMongoClient();
  return c.db(getDbName()).collection<Doc<T>>("kv");
}

export async function kvGet<T>(name: string, scope: Scope = "tenant"): Promise<T | null> {
  if (hasMongo()) {
    const d = await (await coll<T>(scope)).findOne({ _id: name } as never);
    return d ? (d.value as T) : null;
  }
  try {
    return JSON.parse(await fs.readFile(fileFor(name, scope), "utf8")) as T;
  } catch {
    return null;
  }
}

const chains = new Map<string, Promise<unknown>>();

/** Read → change → write. `fn` gets the current value (or null) and returns the new one. */
export async function kvUpdate<T>(name: string, scope: Scope, fn: (cur: T | null) => T | Promise<T>): Promise<T> {
  if (hasMongo()) {
    const c = await coll<T>(scope);
    for (let i = 0; i < 6; i++) {
      const cur = await c.findOne({ _id: name } as never);
      const next = await fn(cur ? (cur.value as T) : null);
      if (!cur) {
        try {
          await c.insertOne({ _id: name, value: next, rev: 1 } as never);
          return next;
        } catch { continue; } // someone else created it first → retry
      }
      const r = await c.updateOne({ _id: name, rev: cur.rev } as never, { $set: { value: next, rev: cur.rev + 1 } } as never);
      if (r.matchedCount === 1) return next;
    }
    throw new Error("Could not save (too many concurrent changes). Please try again.");
  }
  const file = fileFor(name, scope);
  const key = file;
  const prev = chains.get(key) ?? Promise.resolve();
  const run = prev.then(async () => {
    let cur: T | null = null;
    try { cur = JSON.parse(await fs.readFile(file, "utf8")) as T; } catch { cur = null; }
    const next = await fn(cur);
    await fs.mkdir(dataDir(scope), { recursive: true });
    await fs.writeFile(file, JSON.stringify(next), "utf8");
    return next;
  });
  chains.set(key, run.catch(() => undefined));
  return run;
}

export async function kvDelete(name: string, scope: Scope = "tenant"): Promise<void> {
  if (hasMongo()) { await (await coll<unknown>(scope)).deleteOne({ _id: name } as never); return; }
  try { await fs.unlink(fileFor(name, scope)); } catch { /* not there */ }
}
