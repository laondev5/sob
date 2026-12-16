import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Funnel,
  KeyRound,
  ScrollText,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { requireStaff } from "@/lib/session";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
  auditActionCounts,
  auditActors,
  listAuditLog,
  type AuditRow,
} from "@/lib/services/audit-log";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

const PAGE_SIZE = 20;

/** Action prefixes are the family a change belongs to — that is what groups
 *  sixteen actions into something a filter row can carry. */
const FAMILY_LABEL: Record<string, string> = {
  application: "Applications",
  assessment: "Assessments",
  results: "Results",
  certificate: "Certificates",
  settings: "Settings",
  submission: "Submissions",
  attendance: "Attendance",
};

function familyOf(action: string): string {
  return action.split(".")[0] ?? "other";
}

function verbOf(action: string): string {
  return action.split(".").slice(1).join(" ") || action;
}

function actionTone(action: string): Tone {
  switch (familyOf(action)) {
    case "certificate":
      return "gold";
    case "results":
      return "water";
    case "settings":
      return "berry";
    case "application":
      return "leaf";
    case "attendance":
      return "clay";
    default:
      return "moss";
  }
}

/* Keys that read like credentials. Substring match on the lowercased name: the
   sealed Google bundle stores `token`, a reset stores `passwordHash`, a session
   stores `sessionToken` — all must fail closed. */
const SECRET_KEY_PARTS = ["password", "secret", "token", "apikey", "api_key", "authorization"];

function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SECRET_KEY_PARTS.some((part) => lower.includes(part));
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    entity?: string;
    actor?: string;
    q?: string;
    from?: string;
    to?: string;
    page?: string;
    view?: string;
  }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const view = viewOf(params.view);

  /* Whitelist against the service's own constants: an invented action or
     entity in the URL narrows nothing and must not reach the query. */
  const action = AUDIT_ACTIONS.includes(params.action as (typeof AUDIT_ACTIONS)[number])
    ? params.action!
    : "";
  const entity = AUDIT_ENTITIES.includes(params.entity as (typeof AUDIT_ENTITIES)[number])
    ? params.entity!
    : "";
  const actor = params.actor?.trim() ?? "";
  const q = params.q?.trim() ?? "";
  const from = isoDate(params.from);
  const to = endOfDay(params.to);
  const page = Math.max(1, Number(params.page ?? "1") || 1);

  const [list, actors, counts] = await Promise.all([
    listAuditLog({
      action: action || undefined,
      entity: entity || undefined,
      actor: actor || undefined,
      from,
      to,
      page,
      perPage: PAGE_SIZE,
    }),
    auditActors(),
    auditActionCounts(),
  ]);

  /* Free text never reaches the database — the service filters on
     actor/action/entity/date only — so it narrows the rows on this page. */
  const needle = q.toLowerCase();
  const rows = needle
    ? list.rows.filter((row) =>
        [row.actorEmail, row.action, row.entity, row.entityId].some((field) =>
          field.toLowerCase().includes(needle),
        ),
      )
    : list.rows;

  const totalActions = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const filtered = Boolean(action || entity || actor || from || to || q);
  const families = [...new Set(AUDIT_ACTIONS.map(familyOf))];

  /* Every filter lives in the URL, so back/forward restores the exact view. */
  const href = (
    over: Partial<{
      action: string;
      entity: string;
      actor: string;
      q: string;
      from: string;
      to: string;
      page: number;
      view: ViewMode;
    }>,
  ) => {
    const next = new URLSearchParams();
    const values = { action, entity, actor, q, from: params.from ?? "", to: params.to ?? "", page, view, ...over };
    if (values.action) next.set("action", values.action);
    if (values.entity) next.set("entity", values.entity);
    if (values.actor) next.set("actor", values.actor);
    if (values.q) next.set("q", values.q);
    if (values.from) next.set("from", values.from);
    if (values.to) next.set("to", values.to);
    if (values.page > 1) next.set("page", String(values.page));
    if (values.view === "cards") next.set("view", "cards");
    const query = next.toString();
    return query ? `/admin/audit?${query}` : "/admin/audit";
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Rows in the log"
          value={list.total}
          foot={filtered ? "Count for the current filters" : "Every entry ever written"}
          tone="leaf"
          icon={ScrollText}
        />
        <Stat
          label="Most recent activity"
          value={list.rows[0] ? relativeTime(list.rows[0].createdAt) : "—"}
          foot={
            list.rows[0]
              ? `${list.rows[0].actorEmail} · ${list.rows[0].action}`
              : "Nothing has been audited yet"
          }
          tone="gold"
          icon={CalendarClock}
        />
        <Stat
          label="Action families"
          value={families.length}
          foot={`${totalActions.toLocaleString()} rows across the last 1,000 sampled`}
          tone="water"
          icon={Funnel}
        />
        <Stat
          label="Actors in the trail"
          value={actors.length}
          foot={actors.length === 1 ? "One writer of the trail" : "Everyone who has changed something"}
          tone="moss"
          icon={UserRound}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Audit trail</CardTitle>
          <div className="ml-auto">
            <ViewToggle view={view} hrefFor={(next) => href({ view: next, page: 1 })} label="Audit trail layout" />
          </div>
        </CardHeader>

        {/* One GET form carries every control — search, entity, actor, dates —
            so plain links stay server-rendered and no client component is
            needed. Action chips live outside it and rebuild the query. */}
        <form method="GET" action="/admin/audit">
          {action ? <input type="hidden" name="action" value={action} /> : null}
          {view === "cards" ? <input type="hidden" name="view" value="cards" /> : null}
          {params.page && Number(params.page) > 1 ? (
            <input type="hidden" name="page" value={params.page} />
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Action
            </span>
            <Link
              href={href({ action: "", page: 1 })}
              aria-current={action === "" ? "true" : undefined}
              className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                action === ""
                  ? "border-accent bg-accent text-accent-contrast"
                  : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
              }`}
            >
              All
            </Link>
            {families.map((family) => {
              const active = action !== "" && familyOf(action) === family;
              const first = AUDIT_ACTIONS.find((item) => familyOf(item) === family);
              return (
                <Link
                  key={family}
                  href={href({ action: active ? "" : (first ?? ""), page: 1 })}
                  aria-current={active ? "true" : undefined}
                  className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  <span className="min-w-0 truncate">{FAMILY_LABEL[family] ?? family}</span>
                  <span className="shrink-0 text-[11px] opacity-80">
                    {AUDIT_ACTIONS.filter((item) => familyOf(item) === family).reduce(
                      (sum, item) => sum + (counts[item] ?? 0),
                      0,
                    )}
                  </span>
                </Link>
              );
            })}
          </div>

          {action !== "" ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                {FAMILY_LABEL[familyOf(action)] ?? familyOf(action)}
              </span>
              {AUDIT_ACTIONS.filter((item) => familyOf(item) === familyOf(action)).map((item) => {
                const active = item === action;
                return (
                  <Link
                    key={item}
                    href={href({ action: active ? "" : item, page: 1 })}
                    aria-current={active ? "true" : undefined}
                    className={`press inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                      active
                        ? "border-accent bg-accent text-accent-contrast"
                        : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                    }`}
                  >
                    {verbOf(item)}
                    <span className="text-[11px] opacity-80">{counts[item] ?? 0}</span>
                  </Link>
                );
              })}
            </div>
          ) : null}

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <div className="min-w-0 sm:col-span-2 lg:col-span-3">
              <label className="sr-only" htmlFor="audit-q">
                Filter this page by email, action, entity or record id
              </label>
              <div className="relative w-full max-w-[22rem]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <input
                  id="audit-q"
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Filter this page: email, action or record id"
                  className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-[13px] text-fg placeholder:text-muted-foreground focus:border-accent focus:outline-none"
                />
              </div>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground" htmlFor="audit-entity">
                Entity
              </label>
              <select
                id="audit-entity"
                name="entity"
                defaultValue={entity}
                className="h-10 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-[13px] text-fg focus:border-accent focus:outline-none"
              >
                <option value="">Any entity</option>
                {AUDIT_ENTITIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground" htmlFor="audit-actor">
                Actor
              </label>
              <select
                id="audit-actor"
                name="actor"
                defaultValue={actor}
                className="h-10 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-[13px] text-fg focus:border-accent focus:outline-none"
              >
                <option value="">Any actor</option>
                {actors.map((row) => (
                  <option key={row.id || row.email} value={row.email}>
                    {row.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground" htmlFor="audit-from">
                  From
                </label>
                <input
                  id="audit-from"
                  name="from"
                  type="date"
                  defaultValue={params.from ?? ""}
                  className="h-10 rounded-xl border border-border bg-surface px-3 text-[13px] text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground" htmlFor="audit-to">
                  To
                </label>
                <input
                  id="audit-to"
                  name="to"
                  type="date"
                  defaultValue={params.to ?? ""}
                  className="h-10 rounded-xl border border-border bg-surface px-3 text-[13px] text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[12.5px] font-semibold text-accent-contrast"
              >
                Apply
              </button>
            </div>
          </div>
        </form>

        {filtered ? (
          <p className="mt-3 text-[12px] text-muted-foreground">
            {list.total.toLocaleString()} entr{list.total === 1 ? "y" : "ies"} match
            {action ? ` · action: ${action}` : ""}
            {entity ? ` · entity: ${entity}` : ""}
            {actor ? ` · actor: ${actor}` : ""}
            {from || to
              ? ` · between ${from ? formatWat(from, { day: "numeric", month: "short" }) : "the beginning"} and ${to ? formatWat(to, { day: "numeric", month: "short" }) : "now"}`
              : ""}
            {q ? ` · text: “${q}”` : ""}
            .
            <Link href="/admin/audit" className="ml-2 font-semibold text-accent-strong">
              Clear filters
            </Link>
          </p>
        ) : null}

        {list.rows.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<ScrollText />}
            title={filtered ? "No entries match those filters" : "The audit log is empty"}
            hint={
              filtered
                ? "Widen the window or clear one filter. The trail records every staff decision, so a narrow band can genuinely hold nothing."
                : "Every admission decision, grade publish, certificate issue and settings change writes a row here. Nothing has been recorded yet."
            }
            action={
              filtered ? (
                <Link
                  href="/admin/audit"
                  className="press inline-flex h-10 items-center rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
                >
                  Show everything
                </Link>
              ) : undefined
            }
          />
        ) : rows.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<Search />}
            title={`Nothing on this page matches “${q}”`}
            hint="The free-text box narrows the visible page only — emails, actions, entities and record ids. The actor field searches the whole log; try that instead."
            action={
              <Link
                href={href({ q: "", page: 1 })}
                className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline"
              >
                Clear the search
              </Link>
            }
          />
        ) : view === "cards" ? (
          <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {rows.map((row) => (
              <AuditRowItem key={row.id} row={row} />
            ))}
          </ul>
        ) : (
          <DataTable
            className="mt-4"
            label="Audit trail"
            columns={[
              { label: "Who", className: "min-w-[11rem]" },
              { label: "Action" },
              { label: "Entity" },
              { label: "Changed", className: "min-w-[10rem]" },
              { label: "When" },
              { label: <span className="sr-only">Open</span>, className: "text-right" },
            ]}
            rows={rows.map((row) => {
              const tone = actionTone(row.action);
              return {
                cells: [
                  {
                    node: (
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          style={toneStyle(tone)}
                          className="tint-chip inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg overflow-hidden"
                        >
                          <span className="truncate px-1 text-[10.5px] font-bold">{initialsFrom(row.actorEmail)}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block max-w-[14rem] truncate text-[12.5px] font-semibold text-heading">
                            {row.actorEmail}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">{row.actorRole}</span>
                        </span>
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span
                        style={toneStyle(tone)}
                        className="tint-solid inline-flex max-w-full min-w-0 truncate rounded-full px-2.5 py-0.5 text-[11.5px] font-bold"
                      >
                        {row.action}
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="block max-w-[10rem] truncate text-[12px] text-fg">
                        {row.entity}
                        <span className="ml-1 font-mono text-[11px] text-muted-foreground">{shortId(row.entityId)}</span>
                      </span>
                    ),
                  },
                  {
                    node: <span className="block max-w-[14rem] truncate text-[12px] text-fg">{summarize(row)}</span>,
                  },
                  {
                    node: (
                      <span className="whitespace-nowrap text-[12px] text-heading">
                        {formatWat(row.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        <span className="block text-[11px] text-muted-foreground">{relativeTime(row.createdAt)}</span>
                      </span>
                    ),
                  },
                  {
                    className: "text-right",
                    node: (
                      <Link
                        href={`/admin/audit/${encodeURIComponent(row.id)}`}
                        aria-label={`Open audit entry ${row.action}`}
                        className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-heading no-underline hover:border-accent"
                      >
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      </Link>
                    ),
                  },
                ],
              };
            })}
          />
        )}

        <Pager
          page={list.page}
          pages={list.pages}
          total={list.total}
          noun={list.total === 1 ? "entry" : "entries"}
          hrefFor={(next) => href({ page: next })}
        />
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="h-5 w-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <p className="min-w-0">
          The log is append-only: no edit, no delete, not from here and not from the
          database. Secret-looking fields inside a payload — sealed token bundles,
          passwords, session keys — render as{" "}
          <code className="rounded bg-neutral-soft px-1 py-0.5 text-[11px]">[redacted]</code>{" "}
          <KeyRound className="inline h-3.5 w-3.5 align-[-2px]" strokeWidth={1.9} aria-hidden="true" />{" "}
          on the detail page, because the trail must stay readable without ever
          becoming a credential store.
        </p>
      </div>
    </div>
  );
}

function AuditRowItem({ row }: { row: AuditRow }) {
  const tone = actionTone(row.action);
  const changed = summarize(row);
  return (
    <li>
      <Link
        href={`/admin/audit/${encodeURIComponent(row.id)}`}
        style={toneStyle(tone)}
        className="lift tint-card press block p-3.5 no-underline"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="tint-chip inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl">
            <span className="truncate px-1 text-[11px] font-bold">{initialsFrom(row.actorEmail)}</span>
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold">{row.actorEmail}</span>
            <span className="tint-muted block truncate text-[11.5px]">{row.actorRole}</span>
          </span>
          <ArrowRight className="ml-auto h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="tint-solid inline-flex max-w-full min-w-0 truncate rounded-full px-2.5 py-0.5 text-[11.5px] font-bold">
            {row.action}
          </span>
          <span className="tint-muted inline-flex min-w-0 truncate text-[12px]">
            {row.entity}
            <span className="ml-1 font-mono text-[11px] opacity-80">{shortId(row.entityId)}</span>
          </span>
        </span>
        <span className="mt-2 block truncate text-[11.5px]">{changed}</span>
        <span className="tint-muted mt-2 block text-[11.5px]">
          {formatWat(row.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} ·{" "}
          {relativeTime(row.createdAt)}
        </span>
      </Link>
    </li>
  );
}

/** One honest line about the diff: which fields moved, redaction-aware. */
function summarize(row: AuditRow): string {
  const keys = changedKeys(row.before, row.after);
  if (keys.length === 0) return "No field diff stored";
  const shown = keys.slice(0, 3).join(", ");
  return `${keys.length} field${keys.length === 1 ? "" : "s"}: ${shown}${keys.length > 3 ? " …" : ""}`;
}

function changedKeys(before: unknown, after: unknown): string[] {
  const b = isPlainObject(before) ? before : {};
  const a = isPlainObject(after) ? after : {};
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  const out: string[] = [];
  for (const key of keys) {
    if (isSecretKey(key)) continue;
    if (JSON.stringify(b[key]) !== JSON.stringify(a[key])) out.push(key);
  }
  return out.sort();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function initialsFrom(email: string): string {
  const name = email.split("@")[0] ?? email;
  return (
    name
      .replace(/[^a-zA-Z]/g, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function shortId(id: string): string {
  return id.length > 10 ? `${id.slice(0, 6)}…${id.slice(-2)}` : id;
}

function isoDate(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function endOfDay(value: string | undefined): Date | null {
  const start = isoDate(value);
  return start ? new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1) : null;
}
