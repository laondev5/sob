import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { hashPassword } from "better-auth/crypto";
import { loadEnv } from "./_env";

/**
 * Creates the first staff account. There is no other way in: `role` is an
 * `input: false` additional field in `src/lib/auth.ts`, so a sign-up can never
 * make itself staff — which is the point, but it also means the very first
 * admin cannot come from the UI, because the UI that would create one is
 * behind that admin.
 *
 * `seed.ts` is not a substitute. It writes fixture cohorts, modules, students,
 * enrolments, class sessions and publications into nine collections, which is
 * exactly what you do not want in a live database.
 *
 *   ADMIN_EMAIL=me@example.org pnpm db:admin
 *
 * The password is generated unless ADMIN_PASSWORD is set, and is printed once.
 * It is not stored anywhere the script can read back.
 */
loadEnv();

const { getDb } = await import("../src/lib/db/client");

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("ADMIN_EMAIL is required and must be a valid address.");
  process.exit(1);
}

const validRoles = ["admin", "reviewer", "super_admin"] as const;
const role = process.env.ADMIN_ROLE?.trim() ?? "super_admin";
if (!(validRoles as readonly string[]).includes(role)) {
  console.error(`ADMIN_ROLE must be one of ${validRoles.join(", ")} — got "${role}".`);
  process.exit(1);
}

const generated = !process.env.ADMIN_PASSWORD;
const password = process.env.ADMIN_PASSWORD ?? randomBytes(15).toString("base64url");
if (password.length < 10) {
  // Must match minPasswordLength in src/lib/auth.ts, or the account is created
  // and then cannot sign in — the worst kind of failure to discover later.
  console.error("ADMIN_PASSWORD must be at least 10 characters (minPasswordLength in src/lib/auth.ts).");
  process.exit(1);
}

const db = await getDb();
const users = db.collection("user");
const accounts = db.collection("account");
const now = new Date();

const existing = await users.findOne({ email });
if (existing && !process.env.ADMIN_ROTATE) {
  console.log(`${email} already exists (role: ${existing.role ?? "student"}).`);
  console.log("Set ADMIN_ROTATE=1 to replace its password, which locks the current owner out.");
  process.exit(0);
}

const userId = existing?._id ?? new ObjectId();
const name = process.env.ADMIN_NAME?.trim() || (role === "reviewer" ? "Programme Reviewer" : "Programme Admin");

if (existing) {
  await users.updateOne(
    { _id: userId },
    { $set: { role, name, updatedAt: now } },
  );
} else {
  await users.insertOne({
    _id: userId,
    name,
    email,
    emailVerified: true,
    role,
    image: null,
    createdAt: now,
    updatedAt: now,
  });
}

const credential = {
  // Better Auth matches the credential row by accountId === user.id, not by providerId alone.
  accountId: userId.toHexString(),
  providerId: "credential",
  password: await hashPassword(password),
  userId,
  createdAt: now,
  updatedAt: now,
};

const hadCredential = await accounts.findOne({ userId, providerId: "credential" });
if (hadCredential) {
  await accounts.updateOne({ userId, providerId: "credential" }, { $set: credential });
} else {
  await accounts.insertOne({ _id: new ObjectId(), ...credential });
}

console.log(`${existing ? "Updated" : "Created"} ${email} as ${role}.`);
console.log(hadCredential ? "Password replaced." : "Password set.");
if (generated) {
  console.log(`\nSign in at /sign-in with:\n  ${email}\n  ${password}\n`);
  console.log("This is the only time it is written down. There is no change-password screen yet,");
  console.log("so re-run this script with ADMIN_PASSWORD=… (and ADMIN_ROTATE=1) to set a new one.");
}

// The Mongo client keeps the event loop alive, so without this the script prints its answer and
// then hangs — which is what `seed.ts` ends with process.exit(0) for.
process.exit(0);
