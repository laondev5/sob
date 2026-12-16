import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Users,
} from "lucide-react";

export type InstructorTab =
  | "calendar"
  | "curriculum"
  | "students"
  | "timetable"
  | "assessments"
  | "assignments"
  | "results";

const TABS: Array<{ key: InstructorTab; label: string; icon: LucideIcon; href: string }> = [
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/instructor/calendar" },
  { key: "curriculum", label: "Curriculum", icon: BookOpen, href: "/instructor/courses" },
  { key: "students", label: "Students", icon: Users, href: "/instructor/students" },
  { key: "timetable", label: "Timetable", icon: CalendarDays, href: "/instructor/timetable" },
  { key: "assessments", label: "Assessments", icon: ClipboardCheck, href: "/instructor/assessments" },
  { key: "assignments", label: "Assignments", icon: FileText, href: "/instructor/assignments" },
  { key: "results", label: "Results", icon: GraduationCap, href: "/instructor/results" },
];

export function InstructorTabs({
  active,
  basePath,
}: {
  active: InstructorTab;
  basePath?: string;
}) {
  return (
    <nav
      aria-label="Instructor workspace"
      className="flex w-full gap-1 rounded-2xl border border-border bg-surface p-1 sm:w-fit"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const on = tab.key === active;
        const href = basePath ? `${basePath}/${tab.href.replace("/instructor/", "")}` : tab.href;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`press inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-[12.5px] font-semibold no-underline transition-colors sm:flex-none ${
              on
                ? "bg-accent text-accent-contrast"
                : "text-muted-foreground hover:bg-surface-2 hover:text-heading"
            }`}
          >
            <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span className="hidden sm:inline">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
