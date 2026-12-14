import Link from "next/link";
import { ArrowRight, CalendarClock, FileText, KeyRound, Mail, ScrollText, ShieldCheck, UserRound } from "lucide-react";
import { Art } from "@/components/illustration";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import { findAuditRow } from "@/lib/services/audit-log";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit entry" };

const SECRET_KEY_PARTS = ["password", "secret", "token", "apikey", "api_key", "authorization"];

/** Fail closed: any key that reads like a credential hides its value. */
function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SECRET_KEY_PARTS.some((part) => lower.includes(part));
}

const TONE_BY_PREFIX: Record<string, Tone> = {
  application: "leaf",
  assessment: "moss",
  submission: "moss",
  results: "water",
  certificate: "gold",
  settings: "berry",
  attendance: "clay",
};

export default async function AdminAuditDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff();
  const { id } = await params;

  /* findAuditRow returns null for a malformed or missing id — never throws —
     so a stale bookmark lands on the same empty state as a deleted row. */
  const row = await findAuditRow(id);
  if (!row) {
    return (
      <Empty
        icon={<ScrollText />}
        title="No such audit entry"
        hint="Audit ids come from the trail list and never change once written. If you reached this page from an old message or bookmark, the entry may predate the log itself."
        action={
          <Link
            href="/admin/audit"
            className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
          >
            Back to the audit log
          </Link>
        }
      />
    );
  }

  const tone = TONE_BY_PREFIX[row.action.split(".")[0] ?? ""] ?? "moss";

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-[12px]">
        <Link href="/admin/audit" className="font-semibold text-accent-strong no-underline hover:underline">
          Audit log
        </Link>
        <span className="mx-2 text-muted-foreground">/</span>
        <span className="truncate font-mono text-muted-foreground">{row.id}</span>
      </nav>

      <Card className="p-5" style={toneStyle(tone)}>
        <div className="flex flex-wrap items-start gap-3">
          <span className="tint-chip inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
            <ShieldCheck className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="min-w-0 break-words font-display text-[18px] font-bold text-heading">{row.action}</h1>
            <p className="mt-0.5 min-w-0 break-words text-[12.5px] text-muted-foreground">
              {row.entity} · <span className="font-mono">{row.entityId || "no id"}</span>
            </p>
          </div>
          <span className="tint-solid shrink-0 rounded-full px-3 py-1 text-[11.5px] font-bold">
            {relativeTime(row.createdAt)}
          </span>
        </div>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Fact icon={UserRound} label="Actor role" value={row.actorRole} />
          <Fact icon={Mail} label="Actor email" value={row.actorEmail} mono={false} />
          <Fact icon={FileText} label="Actor id" value={row.actorId} />
          <Fact
            icon={CalendarClock}
            label="Written at"
            value={`${formatWat(row.createdAt, { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })} UTC+1`}
            mono={false}
          />
        </dl>

        {row.ip ? (
          <p className="mt-3 truncate text-[11.5px] text-muted-foreground">
            Source address recorded with the row: <span className="font-mono">{row.ip}</span>
          </p>
        ) : (
          <p className="mt-3 text-[11.5px] text-muted-foreground">No source address was captured for this entry.</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <PayloadCard title="Before" value={row.before} />
        <PayloadCard title="After" value={row.after} />
      </div>

      <Note tone="info" icon={<KeyRound className="h-4.5 w-4.5" strokeWidth={1.9} />}>
        <p>
          Values under a key that looks like a credential — password, token, secret, api key,
          authorization — are shown as <code className="rounded bg-neutral-soft px-1 py-0.5 text-[11.5px]">[redacted]</code>.
          The writer of this row should never have stored them, and the reader of this page does not
          need them to judge the decision. Everything else renders exactly as saved.
        </p>
      </Note>

      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin/audit"
          className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline hover:border-accent"
        >
          Back to the audit log
          <ArrowRight className="h-4 w-4 rotate-180" strokeWidth={2} aria-hidden="true" />
        </Link>
        <div className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          <Art art="policy" className="h-8 w-8 shrink-0" />
          <p className="max-w-[46ch] min-w-0">Append-only. This entry cannot be edited or removed from the platform.</p>
        </div>
      </div>
    </div>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
  mono = true,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <span className="min-w-0 truncate">{label}</span>
      </dt>
      <dd className={`mt-1 min-w-0 truncate text-[12.5px] font-semibold text-heading ${mono ? "font-mono" : ""}`}>
        {value || "—"}
      </dd>
    </div>
  );
}

function PayloadCard({ title, value }: { title: string; value: unknown }) {
  const stored = value !== null && value !== undefined;
  return (
    <Card className="p-5">
      <CardHeader className="mb-3">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {!stored ? (
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          {title === "Before"
            ? "Nothing stored — this action created the record rather than changing one."
            : "No resulting payload was stored with this entry."}
        </p>
      ) : isPlainObject(value) && Object.keys(value).length === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">An empty object was stored — no fields were captured.</p>
      ) : (
        <DiffView value={value} />
      )}
      {stored && isPlainObject(value) ? (
        <p className="mt-3 text-[11.5px] text-muted-foreground">
          {Object.keys(value).length} field{Object.keys(value).length === 1 ? "" : "s"} in this snapshot.
        </p>
      ) : null}
    </Card>
  );
}

/**
 * Field-by-field rendering through React only — never dangerouslySetInnerHTML.
 * Unknown shapes fall back to JSON.stringify so nothing is silently dropped,
 * and long user text wraps inside a scroll box instead of stretching the page.
 */
function DiffView({ value }: { value: unknown }) {
  if (!isPlainObject(value)) {
    return (
      <pre className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-2 p-3 font-mono text-[12px] leading-relaxed text-fg">
        {stringify(value)}
      </pre>
    );
  }
  const entries = Object.entries(value);
  if (entries.length === 0) return null;
  return (
    <ul className="max-h-[24rem] space-y-2 overflow-auto pr-1">
      {entries.map(([key, raw]) => (
        <li key={key} className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
          <p className="truncate font-mono text-[11px] font-bold text-muted-foreground">{key}</p>
          {isSecretKey(key) ? (
            <p className="mt-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              [redacted]
            </p>
          ) : (
            <pre className="mt-1 max-h-[16rem] overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-fg">
              {stringify(raw)}
            </pre>
          )}
        </li>
      ))}
    </ul>
  );
}

function stringify(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined) return "not stored";
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    // A circular payload should degrade to text, never take the page down.
    return String(value);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
