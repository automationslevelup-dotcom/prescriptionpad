import path from "path";
import { fs } from "./demo";
import { getMongoClient, getDbName, hasMongo } from "./mongodb";
import type { ManualPayment } from "./earnings";

/** Offline payments (UPI QR / cash / bank). MongoDB when configured, else a JSON file. */
const FILE = path.join(process.cwd(), "data", "manualPayments.json");
type Doc = ManualPayment & { _id: string };
const coll = async () => (await getMongoClient()).db(getDbName()).collection<Doc>("manual_payments");

async function fileRead(): Promise<ManualPayment[]> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e; // never overwrite a damaged ledger with an empty one
  }
}
async function fileWrite(all: ManualPayment[]) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(all), "utf8");
}
let chain: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn);
  chain = run.catch(() => undefined);
  return run;
}

export async function listManual(): Promise<ManualPayment[]> {
  if (!hasMongo()) return fileRead();
  return (await (await coll()).find({}).toArray()).map(({ _id, ...p }) => { void _id; return p as ManualPayment; });
}
export async function addManual(p: ManualPayment) {
  if (hasMongo()) { await (await coll()).insertOne({ _id: p.id, ...p }); return; }
  await locked(async () => fileWrite([p, ...(await fileRead())]));
}
export async function deleteManual(id: string) {
  if (hasMongo()) { await (await coll()).deleteOne({ _id: id }); return; }
  await locked(async () => fileWrite((await fileRead()).filter((p) => p.id !== id)));
}
