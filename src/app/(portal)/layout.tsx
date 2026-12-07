import { PortalShell } from "@/components/portal/shell";
import { recentForBell } from "@/lib/notifications";
import { requireStudent } from "@/lib/session";
import { findCohortById, findStudentByUserId } from "@/lib/services/students";

export const dynamic = "force-dynamic";

const COHORT_STATUS: Record<string, string> = {
  draft: "Not open yet",
  open: "Applications open",
  active: "In session",
  completed: "Completed",
};

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireStudent();
  const [student, bell] = await Promise.all([
    findStudentByUserId(session.user.id),
    recentForBell(session.user.id),
  ]);
  const cohort = await findCohortById(student?.cohortId ?? null);

  const cohortLabel = cohort
    ? `${cohort.name} · ${COHORT_STATUS[cohort.status] ?? cohort.status}`
    : "No cohort assigned yet";

  return (
    <PortalShell
      user={{
        name: student?.fullName ?? session.user.name ?? "Student",
        subtitle: student?.regId ?? session.user.email,
      }}
      contextLabel={cohortLabel}
      nav="student"
      navLabel="Student portal"
      search={{ action: "/portal", placeholder: "Search modules, classes…" }}
      notifications={bell}
    >
      {children}
    </PortalShell>
  );
}
