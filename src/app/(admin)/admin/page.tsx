import Link from "next/link";
import {
  Activity,
  BookOpen,
  CalendarClock,
  CircleCheck,
  Clock3,
  IdCard,
  MailExclamationPoint,
  Megaphone,
  UserCog,
  Users,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Reveal } from "@/components/ui/motion";
import { Stat } from "@/components/ui/stat";
import { toneFor, toneSoft, toneStyle } from "@/components/ui/tint";
import { ADMIN_NAV } from "@/lib/nav";
import { requireStaff } from "@/lib/session";
import { adminSnapshot } from "@/lib/services/admin";
import { instructorsSnapshot } from "@/lib/services/admin-instructors";
import { emailsByDay } from "@/lib/services/dashboard";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  await requireStaff();
  const now = new Date();
  const [snap, emailActivity, teaching] = await Promise.all([
    adminSnapshot(),
    emailsByDay(7, now),
    instructorsSnapshot().catch(() => null),
  ]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
      <div className="min-w-0 space-y-5">
        <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
          <Sparkle className="right-[30%] top-5 h-3.5 w-3.5" />
          <Sparkle className="right-[6%] bottom-10 h-5 w-5" style={{ animationDelay: "1.1s" }} />
          <div className="relative z-10 max-w-[46ch]">
            <p className="eyebrow">Programme administration</p>
            <h1 className="mt-2 text-[1.6rem] leading-tight">Every number on this page is counted</h1>
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {formatWat(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} ·{" "}
              {snap.cohortName ?? "No active cohort"}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Link
                href="/instructor"
                className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
              >
                <UserCog className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                Instructor workspace
              </Link>
              <Link
                href="/"
                className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
              >
                <Megaphone className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                Public site
              </Link>
            </div>
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 top-1/2 hidden h-[190px] w-[190px] -translate-y-1/2 text-chroma-water sm:block lg:right-2"
          >
            <Art art="data" />
          </span>
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <Stat
            label="Active students"
            value={snap.activeStudents}
            foot={snap.cohortName ? `${snap.cohortName} · enrolled` : "Across all cohorts"}
            tone="leaf"
            icon={Users}
          />
          <Stat
            label="Instructors"
            value={teaching?.totals.instructors ?? 0}
            foot={
              teaching
                ? `${teaching.totals.connected} Google connected · ${teaching.totals.classesAhead} classes hosted ahead`
                : "Teaching accounts"
            }
            tone="moss"
            icon={UserCog}
          />
          <Stat
            label="Classes ahead"
            value={snap.upcomingClasses}
            foot={snap.nextClass ? `Next: ${snap.nextClass.title}` : "Nothing on the timetable yet"}
            tone="gold"
            icon={CalendarClock}
          />
          <Stat
            label="Curriculum"
            value={snap.modulesTotal ?? 0}
            foot={`${snap.modulesPublished ?? 0} published · ${snap.modulesDraft ?? 0} draft`}
            tone="berry"
            icon={BookOpen}
            href="/admin/modules"
          />
          <Stat
            label="Published news"
            value={snap.publishedNews}
            foot={snap.draftNews > 0 ? `${snap.draftNews} still in draft` : "No drafts waiting"}
            tone="berry"
            icon={Megaphone}
          />
          <Stat
            label="Emails queued"
            value={snap.emailsQueued}
            foot={
              snap.emailsFailed > 0
                ? `${snap.emailsFailed} failed — needs attention`
                : "Outbox is draining cleanly"
            }
            tone={snap.emailsFailed > 0 ? "clay" : "water"}
            icon={MailExclamationPoint}
            spark={emailActivity}
            emphasis
          />
        </div>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>What is ready in the admin portal</CardTitle>
            <Badge tone="success">Every screen is live</Badge>
          </CardHeader>
          <div className="grid gap-5 sm:grid-cols-2">
            {ADMIN_NAV.map((section, i) => (
              <Reveal key={section.group} delay={i * 0.05}>
                <div
                  style={toneStyle(toneFor(section.group, i))}
                  className="h-full rounded-2xl border border-border bg-surface-2 p-4"
                >
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[color:var(--tint)]">
                    {section.group}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {section.items.map((item) => (
                      <li key={item.href} className="flex items-center gap-2.5 text-[13px]">
                        <span
                          className={
                            item.planned
                              ? "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface text-muted-foreground"
                              : "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success"
                          }
                          aria-hidden="true"
                        >
                          {item.planned ? (
                            <Clock3 className="h-3.5 w-3.5" strokeWidth={2} />
                          ) : (
                            <CircleCheck className="h-3.5 w-3.5" strokeWidth={2} />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-heading">{item.label}</span>
                        <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                          {item.planned ? "Planned" : "Live"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
          <p className="mt-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[12px] text-muted-foreground">
            Every screen in the sidebar is built against the database. A zero on this page means the
            collection is empty, not that the feature is missing.
          </p>
        </Card>
      </div>

      <aside className="min-w-0 space-y-5">
        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Delivery health</CardTitle>
          </CardHeader>
          <ul className="space-y-3.5">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-chroma-leaf-soft text-chroma-leaf">
                <CalendarClock className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-heading">Timetable</span>
                <span className="block break-words text-[12px] text-muted-foreground">
                  {snap.upcomingClasses > 0
                    ? `${snap.upcomingClasses} class${snap.upcomingClasses === 1 ? "" : "es"} scheduled ahead`
                    : "No classes scheduled — the reminder jobs have nothing to send"}
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span
                className={
                  snap.emailsFailed > 0
                    ? "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-danger"
                    : "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-chroma-water-soft text-chroma-water"
                }
              >
                <MailExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-heading">Email outbox</span>
                <span className="block break-words text-[12px] text-muted-foreground">
                  {snap.emailsQueued} waiting, {snap.emailsFailed} failed
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-chroma-berry-soft text-chroma-berry">
                <Activity className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-heading">
                  Scheduled jobs (Cloudflare cron)
                </span>
                <span className="block break-words text-[12px] text-muted-foreground">
                  {snap.lastCron
                    ? `Last run ${snap.lastCron.source} · ${formatWat(snap.lastCron.finishedAt, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })} UTC+1`
                    : "No run has reported in yet — the cron worker still needs deploying"}
                </span>
              </span>
            </li>
          </ul>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-3">
            <span className={toneSoft("moss") + " inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"}>
              <IdCard className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <p className="min-w-0 text-[12.5px] leading-snug text-muted-foreground">
              Results release, certificates and the review queue read the same records the office
              maintains. Nothing here is estimated — a tile appears when its data exists.
            </p>
          </div>
        </Card>
      </aside>
    </div>
  );
}
