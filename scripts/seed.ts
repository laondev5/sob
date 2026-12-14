import { ObjectId } from "mongodb";
import { hashPassword } from "better-auth/crypto";
import { loadEnv } from "./_env";

loadEnv();

const { getDb } = await import("../src/lib/db/client");
const { ensureIndexes } = await import("../src/lib/db/indexes");

const db = await getDb();
await ensureIndexes(db);

const now = new Date();
const year = 2027;
const password = process.env.SEED_PASSWORD ?? "Passw0rd!seed";
const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@pigds.org";
const studentEmail = process.env.SEED_STUDENT_EMAIL ?? "student@pigds.org";

async function upsertUser(input: {
  email: string;
  name: string;
  role: "student" | "admin" | "reviewer" | "super_admin";
}) {
  const users = db.collection("user");
  const accounts = db.collection("account");
  const existing = await users.findOne({ email: input.email });
  if (existing) {
    await users.updateOne(
      { _id: existing._id },
      { $set: { role: input.role, name: input.name, updatedAt: now } },
    );
    await accounts.updateOne(
      { userId: existing._id, providerId: "credential" },
      {
        $set: {
          accountId: existing._id!.toHexString(),
          password: await hashPassword(password),
          updatedAt: now,
        },
      },
    );
    return { id: existing._id.toString(), created: false };
  }
  const _id = new ObjectId();
  await users.insertOne({
    _id,
    name: input.name,
    email: input.email,
    emailVerified: true,
    role: input.role,
    image: null,
    createdAt: now,
    updatedAt: now,
  });
  await accounts.insertOne({
    _id: new ObjectId(),
    // Better Auth matches the credential row by accountId === user.id, not by providerId alone.
    accountId: _id.toHexString(),
    providerId: "credential",
    userId: _id,
    password: await hashPassword(password),
    createdAt: now,
    updatedAt: now,
  });
  return { id: _id.toString(), created: true };
}

const admin = await upsertUser({ email: adminEmail, name: "Programme Admin", role: "super_admin" });
const student = await upsertUser({ email: studentEmail, name: "Amara Okonkwo", role: "student" });

const cohorts = db.collection("cohorts");
let cohort = await cohorts.findOne({ year });
if (!cohort) {
  const _id = new ObjectId();
  cohort = {
    _id,
    name: `Cohort ${year}`,
    year,
    startsAt: new Date(`${year}-02-01T09:00:00.000Z`),
    endsAt: new Date(`${year}-10-31T17:00:00.000Z`),
    regOpenAt: new Date(`${year - 1}-11-01T00:00:00.000Z`),
    regCloseAt: new Date(`${year}-01-15T23:59:59.000Z`),
    status: "active",
    idFormat: "SOB/C{year}/{seq:3}",
    createdAt: now,
  };
  await cohorts.insertOne(cohort);
}
const cohortId = cohort._id!;

// Matched on `regId`, not `userId`: `uniq_reg` is the index that refuses the
// second row, and the seed's fixture email has changed domain since the first
// run — matching on the old user id would look up a row that no longer exists
// and crash on the duplicate registration number instead of updating it.
await db.collection("students").updateOne(
  { regId: `SOB/C${year}/001` },
  {
    $set: {
      userId: student.id,
      cohortId,
      regId: `SOB/C${year}/001`,
      fullName: "Amara Okonkwo",
      email: studentEmail,
      status: "active",
      admittedAt: now,
    },
  },
  { upsert: true },
);

await db.collection("enrollments").updateOne(
  { cohortId, userId: student.id },
  {
    $set: {
      cohortId,
      userId: student.id,
      name: "Amara Okonkwo",
      email: studentEmail,
      status: "active",
      createdAt: now,
    },
  },
  { upsert: true },
);

const sessions = db.collection("class_sessions");
const upcoming = [
  { title: "Foundations of Biodiversity", facilitator: "Dr. Laila Haddad", offset: 55 },
  { title: "Field Survey Methods", facilitator: "Prof. Carlos Alvarez", offset: 24 * 60 + 40 },
  { title: "Conservation Policy & Governance", facilitator: "Dr. Anika Brandt", offset: 3 * 24 * 60 + 30 },
];
for (const [index, item] of upcoming.entries()) {
  const startsAt = new Date(now.getTime() + item.offset * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 90 * 60 * 1000);
  await sessions.updateOne(
    { cohortId, modulePosition: index + 1 },
    {
      $set: {
        cohortId,
        modulePosition: index + 1,
        title: item.title,
        facilitator: item.facilitator,
        startsAt,
        endsAt,
        timezone: "Africa/Lagos",
        meetUrl: `https://meet.google.com/abc-defg-hij${index}`,
        status: "scheduled",
        createdAt: now,
      },
    },
    { upsert: true },
  );
}

const MODULES = [
  {
    title: "Foundations of Biodiversity & Ecology",
    short: "Foundations",
    icon: "sprout",
    facilitator: "Dr. Mateo Silva",
    summary: "What biodiversity is, how ecosystems work and why living systems everywhere are under pressure.",
    topics: [
      "What biodiversity is and why it matters",
      "Ecosystem structure and function",
      "Threats and drivers of loss worldwide",
      "Introduction to conservation practice",
    ],
    outcomes: [
      "Explain biodiversity at genetic, species and ecosystem levels",
      "Identify major threats and their interactions",
      "Describe a conservation intervention end-to-end",
    ],
    isAssessment: false,
  },
  {
    title: "Taxonomy & Systematics",
    short: "Taxonomy",
    icon: "bug",
    facilitator: "Dr. Yuki Tanaka",
    summary: "Classification, identification keys, museum and herbarium practice, and the role of systematics in conservation.",
    topics: [
      "Principles of classification and nomenclature",
      "Building and using identification keys",
      "Herbarium and museum specimen practice",
      "Documenting unknown species",
    ],
    outcomes: [
      "Identify specimens to family level using keys",
      "Prepare a voucher specimen with complete data",
      "Read a taxonomic revision critically",
    ],
    isAssessment: false,
  },
  {
    title: "Conservation Genetics",
    short: "Genetics",
    icon: "dna",
    facilitator: "Dr. Mateo Silva",
    summary: "Genetic diversity, small populations, inbreeding and the use of molecular tools in conservation decisions.",
    topics: [
      "Genetic diversity and effective population size",
      "Inbreeding, drift and adaptation",
      "Molecular tools in the field",
      "Reading a genetics report for management",
    ],
    outcomes: [
      "Explain why genetic diversity matters for small populations",
      "Choose an appropriate marker set for a question",
      "Summarise genetic evidence for a management decision",
    ],
    isAssessment: true,
  },
  {
    title: "Ecosystems & Field Methods",
    short: "Field methods",
    icon: "trees",
    facilitator: "Prof. Ingrid Lindqvist",
    summary: "Survey design, transects, quadrats, sampling and safe field practice.",
    topics: [
      "Survey design and sampling frameworks",
      "Transects, quadrats and point counts",
      "Field notes, data sheets and QA",
      "Safety, permissions and ethics in the field",
    ],
    outcomes: [
      "Design a survey that answers a stated question",
      "Collect a repeatable dataset in the field",
      "Audit your own data for bias",
    ],
    isAssessment: false,
  },
  {
    title: "Wildlife Monitoring & Data",
    short: "Monitoring",
    icon: "binoculars",
    facilitator: "Dr. Elif Kaya",
    summary: "Camera traps, occupancy modelling, data quality and open data practice.",
    topics: [
      "Camera trapping and acoustic monitoring",
      "Occupancy and abundance estimation",
      "Spreadsheets to analysis-ready data",
      "Publishing data responsibly",
    ],
    outcomes: [
      "Plan and run a monitoring programme",
      "Turn raw detections into an analysis dataset",
      "Report uncertainty honestly",
    ],
    isAssessment: false,
  },
  {
    title: "Community Conservation",
    short: "Community",
    icon: "users",
    facilitator: "Ms. Hannah Weber",
    summary: "Participatory approaches, livelihoods, conflict resolution and benefit sharing.",
    topics: [
      "Stakeholder mapping and engagement",
      "Human-wildlife conflict",
      "Benefit sharing and co-management",
      "Facilitating community meetings",
    ],
    outcomes: [
      "Map stakeholders and their interests",
      "Design a benefit-sharing arrangement",
      "Facilitate a conservation discussion without imposing",
    ],
    isAssessment: true,
  },
  {
    title: "Policy, Law & Ethics",
    short: "Policy",
    icon: "scale",
    facilitator: "Adv. Sofia Marchetti",
    summary: "National and international frameworks, permitting, ethics and community rights.",
    topics: [
      "National conservation law and institutions",
      "CBD, CITES and World Heritage",
      "Permits and research approvals",
      "Research and field ethics",
    ],
    outcomes: [
      "Locate the instrument that governs an activity",
      "Prepare a permit application",
      "Apply an ethical review checklist",
    ],
    isAssessment: false,
  },
  {
    title: "Climate Change & Biodiversity",
    short: "Climate",
    icon: "cloud-sun",
    facilitator: "Dr. Tomás Herrera",
    summary: "Climate-biodiversity interactions, resilience, adaptation and restoration.",
    topics: [
      "Species distribution under climate pressure",
      "Ecosystem-based adaptation",
      "Restoration ecology and practice",
      "Climate policy interfaces",
    ],
    outcomes: [
      "Assess climate vulnerability of a site",
      "Design a restoration plan with realistic targets",
      "Link biodiversity work to climate funding",
    ],
    isAssessment: false,
  },
  {
    title: "Capstone Project & Careers",
    short: "Capstone",
    icon: "award",
    facilitator: "Prof. Ingrid Lindqvist",
    summary: "Deliver a conservation project, present your findings and prepare for the comprehensive final examination.",
    topics: [
      "Scoping a deliverable project",
      "Writing a professional report",
      "Presenting to non-specialists",
      "Careers and funding pathways",
    ],
    outcomes: [
      "Deliver a project from proposal to findings",
      "Present conservation evidence clearly",
      "Assemble a portfolio for employers",
    ],
    isAssessment: true,
  },
];

const modulesCol = db.collection("modules");
for (const [index, module] of MODULES.entries()) {
  await modulesCol.updateOne(
    { cohortId: null, position: index + 1 },
    { $set: { cohortId: null, position: index + 1, ...module, createdAt: now } },
    { upsert: true },
  );
}

const PUBLICATIONS = [
  {
    slug: "cohort-c2027-applications-open",
    title: "Cohort C2027 applications are now open",
    excerpt:
      "The School of Biodiversity is accepting applications for its next nine-month cohort. Here is what to prepare and the dates that matter.",
    category: "announcement",
    coverImage: "/media/planting-community.jpg",
    coverAlt: "Two people planting a sapling on a grassy bank beside a lake",
    author: "Admissions Office",
    tags: ["admissions", "cohort"],
    publishedAt: new Date(`${year - 1}-11-20T09:00:00.000Z`),
    body: [
      { type: "p", text: "Applications for the next cohort of the School of Biodiversity are open. The programme runs nine months, entirely online, with one live class each month delivered over Google Meet." },
      { type: "h2", text: "What to have ready" },
      { type: "p", text: "A secondary school certificate or its equivalent, a passport photograph and a short statement about why you want to join. The form takes about fifteen minutes and you can save a draft and return to it." },
      { type: "p", text: "Every application receives a reference number immediately, and a decision by email within ten working days." },
      { type: "quote", text: "We look for curiosity, commitment and a connection to the living world — not just a certificate." },
      { type: "h2", text: "Dates" },
      { type: "p", text: `Applications close shortly before the cohort begins. Check the programme page for the current deadline, and write to sob@schoolofbiodiversity.pigds.org if you need clarification.` },
    ],
  },
  {
    slug: "students-survey-montane-forest-corridor",
    title: "Students survey a montane forest corridor",
    excerpt:
      "A field practicum weekend turned into a baseline dataset for one of the most important wildlife corridors in the tropics.",
    category: "field_notes",
    coverImage: "/media/mangrove-channel.jpg",
    coverAlt: "A still mangrove channel opening onto open water",
    author: "Field Practicum Team",
    tags: ["field", "monitoring"],
    publishedAt: new Date(`${year - 1}-11-12T09:00:00.000Z`),
    body: [
      { type: "p", text: "Module four is where the classroom meets the forest. Students worked in teams through a montane forest corridor, running line transects and setting camera traps in the same way a monitoring programme would." },
      { type: "h2", text: "What the teams collected" },
      { type: "p", text: "Detection records, habitat notes and a data dictionary — the unglamorous part of field biology that decides whether a dataset is usable next year." },
      { type: "p", text: "The datasets stay with the corridor managers, and every student leaves with an analysis-ready file they can defend." },
      { type: "quote", text: "A survey you cannot repeat is an anecdote." },
    ],
  },
  {
    slug: "meet-dr-yuki-tanaka",
    title: "Meet the facilitators: Dr. Yuki Tanaka",
    excerpt:
      "Taxonomy and systematics with the scientist who has spent a decade putting names on species nobody had described.",
    category: "facilitators",
    coverImage: "/media/seedling-growth.jpg",
    coverAlt: "A young conifer sapling on a forest floor",
    author: "Communications",
    tags: ["facilitators", "taxonomy"],
    publishedAt: new Date(`${year - 1}-11-04T09:00:00.000Z`),
    body: [
      { type: "p", text: "Dr. Yuki Tanaka teaches module two. Her work sits in the part of conservation that never makes headlines: describing what exists before anyone can argue for protecting it." },
      { type: "h2", text: "Why taxonomy still matters" },
      { type: "p", text: "Most conservation decisions quietly depend on identification being right. A mislabelled specimen moves an entire protection argument. Students leave the module able to key out a specimen, prepare a voucher and read a revision without being fooled." },
      { type: "p", text: "Her advice to applicants: bring a hand lens, a notebook and the patience to look twice." },
    ],
  },
];

const publicationsCol = db.collection("publications");
for (const pub of PUBLICATIONS) {
  await publicationsCol.updateOne(
    { slug: pub.slug },
    {
      $set: { ...pub, status: "published", seoDescription: pub.excerpt, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
}

await db.collection("settings").updateOne(
  { key: "programme" },
  {
    $set: {
      key: "programme",
      value: {
        name: "School of Biodiversity",
        timezone: "Africa/Lagos",
        checkInOpenMinutes: 10,
        checkInCloseMinutes: 15,
        contactEmail: process.env.CONTACT_EMAIL ?? "sob@schoolofbiodiversity.pigds.org",
      },
      updatedAt: now,
    },
  },
  { upsert: true },
);

console.log(`
Seeded "${db.databaseName}":
  cohort      ${cohort.name} (${cohort.status})
  admin       ${adminEmail}  ${admin.created ? "created" : "already present"}
  student     ${studentEmail}  ${student.created ? "created" : "already present"}
  classes     ${upcoming.length} scheduled (55 min, ~25 h, ~3 d out)
  modules     ${await modulesCol.countDocuments({})}
  news        ${await publicationsCol.countDocuments({ status: "published" })} published
  password    ${password}   ← change before any real deployment

Run the cron tick to queue the class reminders and their emails:
  curl -s -X POST -H "authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/tick
`);
process.exit(0);
