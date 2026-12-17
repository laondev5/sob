import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Inbox,
  Layers,
  LayoutDashboard,
  Megaphone,
  ScrollText,
  Settings,
  UserCheck,
  UserCog,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Route is in the approved information architecture but not built yet. */
  planned?: boolean;
};
export type NavGroup = { group: string; items: readonly NavItem[] };

export const STUDENT_NAV: readonly NavGroup[] = [
  {
    group: "Learning",
    items: [
      { href: "/portal", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/portal/modules", label: "Modules & materials", icon: BookOpen },
      { href: "/portal/assignments", label: "Assignments & assessments", icon: FileText },
    ],
  },
  {
    group: "Schedule",
    items: [
      {
        href: "/portal/calendar",
        label: "Calendar & online classes",
        icon: CalendarDays,
      },
      { href: "/portal/attendance", label: "Attendance", icon: UserCheck },
    ],
  },
  {
    group: "Progress",
    items: [{ href: "/portal/results", label: "Results & record", icon: GraduationCap }],
  },
  {
    group: "Account",
    items: [
      { href: "/portal/notifications", label: "Notifications", icon: Bell },
      { href: "/portal/profile", label: "My profile", icon: UserRound },
    ],
  },
] as const;

export const ADMIN_NAV: readonly NavGroup[] = [
  {
    group: "Programme",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/admin/applications", label: "Application review", icon: Inbox },
      { href: "/admin/cohorts", label: "Cohorts", icon: Layers },
      { href: "/admin/students", label: "Students & roster", icon: Users },
      { href: "/admin/instructors", label: "Instructors & teaching", icon: UserCog },
    ],
  },
  {
    group: "Delivery",
    items: [
      { href: "/admin/timetable", label: "Timetable & Meet links", icon: CalendarDays },
      { href: "/admin/assessments", label: "Assessments & papers", icon: ClipboardCheck },
      { href: "/admin/assignments", label: "Assignment marking", icon: FileText },
      { href: "/admin/results", label: "Results & grades", icon: GraduationCap },
      { href: "/admin/certificates", label: "Certificates", icon: Award },
    ],
  },
  {
    group: "Content",
    items: [
      { href: "/admin/news", label: "News & publications", icon: Megaphone },
      { href: "/admin/modules", label: "Modules & materials", icon: BookOpen },
      { href: "/admin/materials", label: "Materials library", icon: FileText },
    ],
  },
  {
    group: "System",
    items: [
      { href: "/admin/audit", label: "Audit log", icon: ScrollText },
      { href: "/admin/settings", label: "Programme settings", icon: Settings },
      { href: "/admin/account", label: "Your account", icon: UserRound },
    ],
  },
] as const;

export const INSTRUCTOR_NAV: readonly NavGroup[] = [
  {
    group: "Teaching",
    items: [
      { href: "/instructor", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/instructor/calendar", label: "Calendar & classes", icon: CalendarDays },
      { href: "/instructor/courses", label: "Curriculum", icon: BookOpen },
    ],
  },
  {
    group: "Students",
    items: [
      { href: "/instructor/students", label: "My students", icon: Users },
      { href: "/instructor/results", label: "Results & grades", icon: GraduationCap },
    ],
  },
  {
    group: "Delivery",
    items: [
      { href: "/instructor/timetable", label: "Timetable & online classes", icon: CalendarDays },
      { href: "/instructor/assessments", label: "Assessments & papers", icon: ClipboardCheck },
      { href: "/instructor/assignments", label: "Assignment marking", icon: FileText },
      { href: "/instructor/materials", label: "Materials", icon: FileText },
    ],
  },
] as const;

/**
 * The nav lists hold icon components, and a Server Component may not pass a
 * function to a Client Component. So the shell asks for a list by key and
 * resolves it client-side instead of receiving the objects.
 */
export const NAV_BY_KEY = {
  student: STUDENT_NAV,
  admin: ADMIN_NAV,
  instructor: INSTRUCTOR_NAV,
} as const;
export type NavKey = keyof typeof NAV_BY_KEY;

/**
 * Detail routes that belong to a merged nav page and therefore have no item of
 * their own. `/portal/assessments/[id]` is still the exam runner behind the
 * "Assessments" tab, so its crumb should name that tab, not fall back to Overview.
 */
const CRUMB_ALIASES: ReadonlyArray<{ prefix: string; label: string }> = [
  { prefix: "/portal/assessments", label: "Assignments & assessments" },
];

export function crumbFor(pathname: string, nav: readonly NavGroup[] = STUDENT_NAV) {
  let best: { label: string; length: number } | null = null;
  for (const section of nav) {
    for (const item of section.items) {
      const matches = item.exact ? pathname === item.href : pathname.startsWith(item.href);
      if (matches && (!best || item.href.length > best.length)) {
        best = { label: item.label, length: item.href.length };
      }
    }
  }
  if (nav === STUDENT_NAV) {
    for (const alias of CRUMB_ALIASES) {
      if (pathname.startsWith(alias.prefix) && (!best || alias.prefix.length > best.length)) {
        best = { label: alias.label, length: alias.prefix.length };
      }
    }
  }
  return best?.label ?? "Overview";
}
