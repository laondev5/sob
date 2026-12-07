import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";

/**
 * Local MongoDB without Docker: a single-node replica set on 127.0.0.1:27017 with
 * on-disk data in .mongo-data (so restarting keeps your records). Needed because
 * transactions require a replica set. Use a real replica set (docker-compose.yml)
 * for anything shared.
 */
const dbPath = resolve(process.cwd(), ".mongo-data");
mkdirSync(dbPath, { recursive: true });

const replSet = await MongoMemoryReplSet.create({
  replSet: { name: "rs0", count: 1, storageEngine: "wiredTiger" },
  instanceOpts: [{ port: 27017, dbPath }],
});

console.log(`\nMongoDB replica set listening on ${replSet.getUri("sob")}`);
console.log(`Data directory: ${dbPath}`);
console.log("Keep this terminal open; stop with Ctrl-C.\n");

process.on("SIGINT", async () => {
  // Without doCleanup: false the library deletes .mongo-data on stop, so every
  // restart would begin from an empty database.
  await replSet.stop({ doCleanup: false });
  process.exit(0);
});

await new Promise(() => {});
