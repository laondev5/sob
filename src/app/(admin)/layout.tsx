import { PortalShell } from "@/components/portal/shell";
import { recentForBell } from "@/lib/notifications";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireStaff();
  const bell = await recentForBell(session.user.id);

  return (
    <PortalShell
      user={{
        name: session.user.name || "Programme office",
        subtitle: session.user.email,
      }}
      contextLabel="Programme administration"
      nav="admin"
      navLabel="Admin"
      notifications={bell}
      view={{ emptyNote: "Review queues, timetable changes and system notices arrive here." }}
    >
      {children}
    </PortalShell>
  );
}
