import { CircleExclamationPoint } from "lucide-react";
import { GoogleConnectCard } from "@/components/admin/google-connect";
import { Note } from "@/components/ui/empty";
import { googleReady } from "@/lib/google/config";
import type { GoogleConnectionView } from "@/lib/services/google";
import type { TeachingScope } from "@/lib/services/teaching";

/**
 * The Google block on instructor surfaces. Staff acting as an instructor see
 * that instructor's connection state (they cannot connect it for them — the
 * OAuth round-trip signs in as whoever is at the keyboard), while everyone
 * else sees the connect card for their own account.
 */
export function InstructorGooglePanel({
  scope,
  connection,
  targetHost,
  returnTo,
}: {
  scope: TeachingScope;
  connection: GoogleConnectionView;
  targetHost: { connected: boolean; googleEmail: string | null } | null;
  returnTo: string;
}) {
  if (scope.actingAs) {
    return targetHost?.connected ? (
      <Note tone="success">
        {scope.ownerName}’s Google account is connected ({targetHost.googleEmail}), so classes
        scheduled in their courses get their Meet room on that account.
      </Note>
    ) : (
      <Note
        tone="warn"
        icon={<CircleExclamationPoint className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
      >
        {scope.ownerName} has not connected a Google account yet. Ask them to sign in at
        /instructor/sign-in and connect it — or switch back to “Myself” and host the class on your
        own admin Google account.
      </Note>
    );
  }
  return (
    <GoogleConnectCard
      connection={{
        ready: googleReady(),
        connected: connection.connected,
        email: connection.email,
        usable: connection.usable,
        needsAttention: connection.needsAttention,
        eventsCreated: connection.eventsCreated,
        returnTo,
      }}
    />
  );
}
