import { loadEnv } from "./_env";

loadEnv();

const { getDb } = await import("../src/lib/db/client");
const { ensureIndexes } = await import("../src/lib/db/indexes");

const db = await getDb();
await ensureIndexes(db);

const names = (await db.listCollections().toArray()).map((c) => c.name).sort();
console.log(`\nDatabase "${db.databaseName}" ready at ${process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017"}`);
console.log(`${names.length} collections: ${names.join(", ")}\n`);
process.exit(0);
