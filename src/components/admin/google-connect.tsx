"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, KeyRound, LoaderCircle, LogOut, RefreshCw, Video } from "lucide-react";
import { Note } from "@/components/ui/empty";
import { checkGoogleAction, disconnectGoogleAction } from "@/lib/actions/google";
import { reportAction } from "@/lib/toast";
import { toneStyle } from "@/components/ui/tint";

/**
 * Whose Gmail the classes are hosted on.
 *
 * This is deliberately a *person's* connection and not a school-wide one: a Meet
 * room created by the school's service account belongs to nobody teaching, so the
 * facilitator cannot control it, cannot see it on their own calendar and cannot
 * recover it when a class moves. The card therefore only ever speaks about the one
 * account the signed-in member connected, and never lists other people's addresses.
 */

export type GoogleConnectionInput = {
  /** False when GOOGLE_CLIENT_ID/SECRET are missing, i.e. the flow cannot start. */
  ready: boolean;
  connected: boolean;
  email: string | null;
  /** True unless the stored token bundle cannot be decrypted. */
  usable: boolean;
  needsAttention: string | null;
  eventsCreated: number;
  returnTo: string;
};

export function GoogleConnectCard({ connection }: { connection: GoogleConnectionInput }) {
  const router = useRouter();
  const [pending, setPending] = useState<"check" | "disconnect" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const connectHref = `/api/google/connect?returnTo=${encodeURIComponent(connection.returnTo)}`;

  async function run(kind: "check" | "disconnect") {
    setPending(kind);
    setNotice(null);
    if (kind === "disconnect") {
      const ok = await reportAction(
        disconnectGoogleAction({}),
        (data) =>
          data.warning ?? "Google disconnected. New classes will need a connection before they can get a Meet room.",
      );
      setPending(null);
      if (ok) router.refresh();
      return;
    }
    const envelope = await checkGoogleAction({}).catch(() => null);
    setPending(null);
    const ok = await reportAction(Promise.resolve(envelope), "Google is reachable — links will be created on your account.");
    if (ok && envelope?.data?.ok) setNotice(`Working as ${envelope.data.data.email || "your Google account"}.`);
    router.refresh();
  }

  if (!connection.ready) {
    return (
      <Note tone="warn">
        <strong className="font-semibold text-heading">Google sign-in is not configured.</strong> Online classes need
        each facilitator to connect their own Gmail so the Meet room belongs to them. Set{" "}
        <code className="rounded bg-surface-2 px-1 py-0.5 text-[11.5px]">GOOGLE_CLIENT_ID</code>,{" "}
        <code className="rounded bg-surface-2 px-1 py-0.5 text-[11.5px]">GOOGLE_CLIENT_SECRET</code> and{" "}
        <code className="rounded bg-surface-2 px-1 py-0.5 text-[11.5px]">GOOGLE_TOKEN_KEY</code> in the server
        environment, then reload this page. Until then, paste a Meet link onto each class by hand.
      </Note>
    );
  }

  const tone = connection.connected && connection.usable && !connection.needsAttention ? "leaf" : connection.connected ? "gold" : "water";

  return (
    <section style={toneStyle(tone)} className="tint-card p-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5">
        <span className="tint-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <Video className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-[15rem]">
          <h2 className="text-[13.5px] font-semibold text-heading">
            {connection.connected
              ? connection.usable
                ? "Your Google account is connected"
                : "Your Google connection needs reconnecting"
              : "Connect the Gmail that will host your classes"}
          </h2>
          <p className="tint-muted mt-0.5 break-words text-[12px] leading-snug">
            {connection.connected ? (
              <>
                <span className="font-semibold text-heading">{connection.email || "Google account"}</span> ·{" "}
                {connection.eventsCreated} {connection.eventsCreated === 1 ? "room" : "rooms"} created from it. Meet
                links are made on this account, so it is the one that appears as organiser on the class calendar.
              </>
            ) : (
              "One sign-in, and every class you publish afterwards gets its Meet room on your own calendar. It is the Gmail you actually teach from — students join the room you host."
            )}
          </p>
          {connection.needsAttention ? (
            <p className="mt-1.5 min-w-0 break-words text-[12px] font-semibold leading-snug text-[color:var(--tint)]">
              {connection.needsAttention}
            </p>
          ) : null}
          {notice ? (
            <p className="mt-1.5 flex items-start gap-1.5 text-[12px] font-semibold leading-snug text-[color:var(--tint)]">
              <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              {notice}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {connection.connected ? (
            <>
              <button
                type="button"
                onClick={() => void run("check")}
                disabled={pending !== null}
                className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
              >
                {pending === "check" ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                )}
                {pending === "check" ? "Checking…" : "Check it works"}
              </button>
              <button
                type="button"
                onClick={() => void run("disconnect")}
                disabled={pending !== null}
                className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading transition-colors hover:border-danger disabled:opacity-55"
              >
                {pending === "disconnect" ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                )}
                {pending === "disconnect" ? "Removing…" : "Disconnect"}
              </button>
              <a
                href={connectHref}
                className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading no-underline transition-colors hover:border-accent"
              >
                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                Reconnect
              </a>
            </>
          ) : (
            <a
              href={connectHref}
              className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
            >
              <Video className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Connect Google
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
