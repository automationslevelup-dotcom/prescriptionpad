import path from "path";
import { promises as realFs } from "fs";
import { getRawMongoClient, getDbName, hasMongo } from "./mongodb";
import { SLUG_RE } from "./tenant";

/**
 * Permanently removes everything an astrologer saved (their own database / data folder).
 * Atlas users with only the "read and write" role are NOT allowed to dropDatabase, so we
 * try that first and otherwise drop / empty every collection one by one (always allowed).
 */
export async function wipeTenantData(slug: string): Promise<void> {
  if (!SLUG_RE.test(slug)) throw new Error("Bad account name");
  if (hasMongo()) {
    const db = (await getRawMongoClient()).db(`${getDbName()}__${slug}`);
    try { await db.dropDatabase(); return; } catch { /* fall through to per-collection */ }
    const cols = await db.listCollections({}, { nameOnly: true }).toArray();
    for (const c of cols) {
      try { await db.collection(c.name).drop(); }
      catch { await db.collection(c.name).deleteMany({}); }
    }
    return;
  }
  const root = path.join(process.cwd(), "data");
  const dir = path.join(root, slug);
  if (!dir.startsWith(root + path.sep)) throw new Error("Bad path");
  await realFs.rm(dir, { recursive: true, force: true });
}
