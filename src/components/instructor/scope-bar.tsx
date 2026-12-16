import Link from "next/link";
import { Check, UserRound } from "lucide-react";
import type { InstructorOption, TeachingScope } from "@/lib/services/teaching";

/**
 * Staff-only switcher for the instructor workspace. "As myself" is the programme
 * team overseeing every course and hosting classes on their own admin Google;
 * an instructor chip is acting on that instructor's behalf (`?as=`), which every
 * page and action reads through `teachingScope`.
 */
export function ScopeBar({
  scope,
  instructors,
  basePath,
}: {
  scope: TeachingScope;
  instructors: InstructorOption[];
  basePath: string;
}) {
  if (!scope.isStaff) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-surface p-3">
      <span className="mr-1 inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        <UserRound className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        Viewing as
      </span>
      <Link
        href={basePath}
        aria-current={!scope.actingAs ? "true" : undefined}
        className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
          !scope.actingAs
            ? "border-accent bg-accent text-accent-contrast"
            : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
        }`}
      >
        {!scope.actingAs ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" /> : null}
        Myself — programme team (all courses)
      </Link>
      {instructors.map((person) => {
        const active = scope.actingAs && scope.ownerId === person.id;
        return (
          <Link
            key={person.id}
            href={`${basePath}?as=${person.id}`}
            aria-current={active ? "true" : undefined}
            className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
              active
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
            }`}
          >
            <span className="min-w-0 truncate">{person.name}</span>
            <span className="shrink-0 text-[11px] opacity-80">instructor</span>
          </Link>
        );
      })}
      {instructors.length === 0 ? (
        <Link
          href="/admin/instructors"
          className="text-[12px] text-muted-foreground no-underline underline-offset-4 hover:text-heading hover:underline"
        >
          No instructor accounts yet — create one
        </Link>
      ) : null}
    </div>
  );
}
