import { PortalShell } from "@/components/portal/shell";
import { recentForBell } from "@/lib/notifications";
import { requireTeaching } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const session = await requireTeaching();
  const bell = await recentForBell(session.user.id);

  return (
    <PortalShell
      user={{
        name: session.user.name || "Instructor",
        subtitle: session.user.email,
      }}
      contextLabel="Instructor workspace"
      nav="instructor"
      navLabel="Instructor"
      notifications={bell}
      view={{ emptyNote: "Class changes, material updates and student activity arrive here." }}
    >
      {children}
    </PortalShell>
  );
}
