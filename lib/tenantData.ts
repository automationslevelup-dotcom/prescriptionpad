import path from "path";
import { promises as realFs } from "fs";
import { getRawMongoClient, getDbName, hasMongo } from "./mongodb";
import { SLUG_RE } from "./tenant";

/** Permanently removes everything an astrologer saved (their own database / data folder). */
export async function wipeTenantData(slug: string): Promise<void> {
  if (!SLUG_RE.test(slug)) throw new Error("Bad account name");
  if (hasMongo()) {
    await (await getRawMongoClient()).db(`${getDbName()}__${slug}`).dropDatabase();
    return;
  }
  const root = path.join(process.cwd(), "data");
  const dir = path.join(root, slug);
  if (!dir.startsWith(root + path.sep)) throw new Error("Bad path");
  await realFs.rm(dir, { recursive: true, force: true });
}
