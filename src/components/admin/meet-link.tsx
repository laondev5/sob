"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Video, VideoOff } from "lucide-react";
import { createMeetLinkAction } from "@/lib/actions/google";
import { reportAction } from "@/lib/toast";

/**
 * Puts a class's Meet room on the host's own Google calendar and writes the link back
 * onto the class.
 *
 * It exists as an explicit action because saving a class must never depend on Google:
 * a network failure during a save would otherwise look like the timetable refused the
 * edit. Here the only thing at risk is the room, so the button says what happened to
 * the room — including whose Gmail it landed on, which is the part an office manager
 * cannot otherwise tell apart.
 */
export function MeetLinkButton({
  sessionId,
  title,
  hasRoom,
  hostUserId,
}: {
  sessionId: string;
  title: string;
  /** True when a link already exists, so this becomes a re-sync rather than a create. */
  hasRoom: boolean;
  /** Staff acting as an instructor: create the room on that instructor's connected Gmail. */
  hostUserId?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run() {
    setPending(true);
    setFailed(false);
    const ok = await reportAction(
      createMeetLinkAction({ sessionId, ...(hostUserId ? { hostUserId } : {}) }),
      (data) =>
        data.created
          ? `Meet room created for “${title}” on ${data.hostEmail}.`
          : `That room is back in step with the class — still ${data.hostEmail}'s Meet.`,
    );
    setPending(false);
    if (!ok) setFailed(true);
    else router.refresh();
  }

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={pending}
      title={
        failed
          ? "Google refused the last attempt. Try again, or reconnect Google from the panel above."
          : hasRoom
            ? "Push the current date and title onto the Google event"
            : "Create a Meet room on the connected Gmail and attach it to this class"
      }
      className={`press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors disabled:opacity-55 ${
        failed
          ? "border-danger bg-surface text-danger"
          : "border-border bg-surface text-heading hover:border-accent"
      }`}
    >
      {pending ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
      ) : failed ? (
        <VideoOff className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      ) : (
        <Video className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      )}
      {pending ? "Working…" : failed ? "Try again" : hasRoom ? "Sync link" : "Meet link"}
    </button>
  );
}
