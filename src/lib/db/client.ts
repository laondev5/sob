import { MongoClient, type ClientSession, type Db } from "mongodb";

const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
const dbName = process.env.MONGODB_DB ?? "sob";
let replicaSet: boolean | undefined;

type MongoGlobal = typeof globalThis & {
  __sobMongoClient?: MongoClient;
  __sobMongoConnect?: Promise<MongoClient>;
  __sobMongoIndexes?: Promise<void>;
};

const globalForMongo = globalThis as MongoGlobal;

export function getMongoClient(): MongoClient {
  if (!globalForMongo.__sobMongoClient) {
    globalForMongo.__sobMongoClient = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8_000,
    });
  }
  return globalForMongo.__sobMongoClient;
}

export function getDbSync(): Db {
  return getMongoClient().db(dbName);
}

export async function getDb(): Promise<Db> {
  if (!globalForMongo.__sobMongoConnect) {
    const connecting = getMongoClient().connect();
    // A rejected connect must not be cached, or the app stays broken for every
    // later request even after MongoDB comes back. Drop the client too: a failed
    // one will not re-handshake on the next connect() call.
    globalForMongo.__sobMongoConnect = connecting;
    connecting.catch(() => {
      if (globalForMongo.__sobMongoConnect === connecting) {
        globalForMongo.__sobMongoConnect = undefined;
        globalForMongo.__sobMongoClient = undefined;
      }
    });
  }
  const client = await globalForMongo.__sobMongoConnect;
  const db = client.db(dbName);
  if (!globalForMongo.__sobMongoIndexes) {
    const { ensureIndexes } = await import("./indexes");
    globalForMongo.__sobMongoIndexes = ensureIndexes(db).catch((error) => {
      globalForMongo.__sobMongoIndexes = undefined;
      throw error;
    });
  }
  await globalForMongo.__sobMongoIndexes;
  return db;
}

export async function withTransaction<T>(
  fn: (ctx: { client: MongoClient; session: ClientSession }) => Promise<T>,
): Promise<T> {
  const client = getMongoClient();
  await getDb();
  if (!(await hasReplicaSet(client))) {
    // Standalone mongod (a dev shortcut) cannot run transactions. Multi-write
    // atomicity is a production guarantee, so fail loudly instead of pretending.
    throw new Error(
      "MongoDB transactions unavailable: connect to a replica set (docker compose up -d mongo && rs.initiate()).",
    );
  }
  const session = client.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn({ client, session });
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function hasReplicaSet(client: MongoClient) {
  if (replicaSet !== undefined) return replicaSet;
  try {
    const info = await client.db("admin").command({ hello: 1 });
    replicaSet = typeof info.setName === "string" && info.setName.length > 0;
  } catch {
    replicaSet = false;
  }
  return replicaSet;
}
