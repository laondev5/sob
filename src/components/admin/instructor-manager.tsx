"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EllipsisVertical, ExternalLink, LoaderCircle, Mail, Pencil, Trash2, UserPlus, X } from "lucide-react";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Note } from "@/components/ui/empty";
import {
  createInstructorAction,
  deleteInstructorAction,
  sendInstructorWelcomeAction,
  updateInstructorAction,
} from "@/lib/actions/instructors";
import { reportAction } from "@/lib/toast";
import {
  instructorCreateSchema,
  instructorUpdateSchema,
} from "@/lib/validation/instructors";

function issuesOf(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

export function InstructorCreateDialog() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function open() {
    setErrors({});
    setServerError(null);
    dialogRef.current?.showModal();
    requestAnimationFrame(() => nameRef.current?.focus());
  }

  function close() {
    if (pending) return;
    dialogRef.current?.close();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const parsed = instructorCreateSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      setErrors(issuesOf(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const envelope = await createInstructorAction(parsed.data).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      (data) =>
        data.emailSent
          ? `${data.name}'s account is ready and a welcome email is on its way to ${data.email}.`
          : `${data.name}'s account is ready, but the welcome email could not be sent. Share the temporary password with ${data.email} directly.`,
    );
    setPending(false);
    if (!ok) {
      if (envelope?.data && !envelope.data.ok) {
        if (envelope.data.code === "duplicate") setErrors({ email: envelope.data.message });
        else setServerError(envelope.data.message);
      } else {
        setServerError("The account could not be created. Check your connection and try again.");
      }
      return;
    }
    setName("");
    setEmail("");
    setPassword("");
    dialogRef.current?.close();
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast"
      >
        <UserPlus className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        New instructor
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => {
          if (!pending) dialogRef.current?.close();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !pending) dialogRef.current?.close();
        }}
        aria-labelledby="instructor-create-title"
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-fg backdrop:bg-black/45"
      >
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="instructor-create-title" className="text-[15px] font-semibold text-heading">
                Create an instructor account
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                The account signs in at <code className="font-mono">/instructor/sign-in</code> and lands on
                the instructor dashboard. A welcome email goes out as soon as you create it. Assign months
                to it from the curriculum editor — when editing any month, pick this person under
                "Instructor".
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={pending}
              aria-label="Close"
              className="press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:text-heading disabled:opacity-55"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-3.5" noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <Label htmlFor="instructor-name">Full name</Label>
                <Input
                  ref={nameRef}
                  id="instructor-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Dr …"
                  autoComplete="off"
                  disabled={pending}
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name ? <FieldError>{errors.name}</FieldError> : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor="instructor-email">Email address</Label>
                <Input
                  id="instructor-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.org"
                  autoComplete="off"
                  disabled={pending}
                  aria-invalid={Boolean(errors.email)}
                />
                {errors.email ? <FieldError>{errors.email}</FieldError> : null}
              </div>
            </div>
            <div className="min-w-0">
              <Label htmlFor="instructor-password">Temporary password</Label>
              <Input
                id="instructor-password"
                type="text"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 10 characters"
                autoComplete="new-password"
                disabled={pending}
                aria-invalid={Boolean(errors.password)}
              />
              {errors.password ? (
                <FieldError>{errors.password}</FieldError>
              ) : (
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                  Share it with the instructor directly — the email never contains a password. They
                  will be asked to choose their own the first time they sign in.
                </p>
              )}
            </div>
            {serverError ? <Note tone="danger">{serverError}</Note> : null}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={pending}
                className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-55"
              >
                {pending ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <UserPlus className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                )}
                {pending ? "Creating…" : "Create instructor account"}
              </button>
              <button
                type="button"
                onClick={close}
                disabled={pending}
                className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}

export function InstructorRowActions({
  instructor,
  canDelete,
  workspaceHref,
}: {
  instructor: { id: string; name: string; email: string };
  canDelete: boolean;
  workspaceHref?: string;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [name, setName] = useState(instructor.name);
  const [email, setEmail] = useState(instructor.email);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [welcomePending, setWelcomePending] = useState(false);
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setMenuPosition({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
  }, [menuOpen]);

  async function sendWelcome() {
    if (welcomePending) return;
    setWelcomePending(true);
    setMenuOpen(false);
    const envelope = await sendInstructorWelcomeAction({ id: instructor.id }).catch(() => null);
    await reportAction(
      Promise.resolve(envelope),
      (data) => `Welcome email sent to ${data.email}.`,
    );
    setWelcomePending(false);
  }

  function openEdit() {
    setName(instructor.name);
    setEmail(instructor.email);
    setPassword("");
    setErrors({});
    setServerError(null);
    setMode("edit");
    setMenuOpen(false);
    requestAnimationFrame(() => editDialogRef.current?.showModal());
  }

  function closeEdit() {
    if (pending) return;
    editDialogRef.current?.close();
    setMode("idle");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const parsed = instructorUpdateSchema.safeParse({
      id: instructor.id,
      name,
      email,
      password,
    });
    if (!parsed.success) {
      setErrors(issuesOf(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const envelope = await updateInstructorAction(parsed.data).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      (data) =>
        data.passwordChanged
          ? `${data.name}'s details were saved and their password was reset — they will sign in again with it and choose a new one.`
          : `${data.name}'s details were saved.`,
    );
    setPending(false);
    if (!ok) {
      if (envelope?.data && !envelope.data.ok) {
        if (envelope.data.code === "duplicate") setErrors({ email: envelope.data.message });
        else setServerError(envelope.data.message);
      } else {
        setServerError("The changes could not be saved. Check your connection and try again.");
      }
      return;
    }
    editDialogRef.current?.close();
    setMode("idle");
    router.refresh();
  }

  function openDelete() {
    setServerError(null);
    setMode("delete");
    setMenuOpen(false);
    requestAnimationFrame(() => editDialogRef.current?.showModal());
  }

  async function remove() {
    setServerError(null);
    setPending(true);
    const envelope = await deleteInstructorAction({ id: instructor.id }).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      `${instructor.name}'s account was deleted.`,
    );
    setPending(false);
    if (!ok) {
      if (envelope?.data && !envelope.data.ok) setServerError(envelope.data.message);
      else setServerError("The account could not be deleted. Check your connection and try again.");
      return;
    }
    editDialogRef.current?.close();
    setMode("idle");
    router.refresh();
  }

  return (
    <>
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={`Actions for ${instructor.name}`}
          className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:text-heading"
        >
          <EllipsisVertical className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {menuOpen && menuPosition ? (
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-50 w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
            style={{ top: menuPosition.top, right: menuPosition.right }}
          >
            <button
              type="button"
              onClick={openEdit}
              className="press flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-heading transition-colors hover:bg-surface-2"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => void sendWelcome()}
              disabled={welcomePending}
              className="press flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-heading transition-colors hover:bg-surface-2 disabled:opacity-55"
            >
              {welcomePending ? (
                <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              )}
              {welcomePending ? "Sending…" : "Welcome email"}
            </button>
            {canDelete ? (
              <button
                type="button"
                onClick={openDelete}
                className="press flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-danger transition-colors hover:bg-danger-soft"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                Delete
              </button>
            ) : null}
            {workspaceHref ? (
              <a
                href={workspaceHref}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-heading no-underline transition-colors hover:bg-surface-2"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                Open workspace
              </a>
            ) : null}
          </div>,
          document.body,
        )
      ) : null}

      <dialog
        ref={editDialogRef}
        onClose={() => {
          if (!pending) {
            editDialogRef.current?.close();
            setMode("idle");
          }
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget && !pending) {
            editDialogRef.current?.close();
            setMode("idle");
          }
        }}
        aria-labelledby="instructor-edit-title"
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-fg backdrop:bg-black/45"
      >
        <div className="p-5">
          {mode === "edit" ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="instructor-edit-title" className="text-[15px] font-semibold text-heading">
                    Edit {instructor.name}
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                    Change the name or email, or set a new password to force a re-sign-in.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeEdit}
                  disabled={pending}
                  aria-label="Close"
                  className="press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:text-heading disabled:opacity-55"
                >
                  <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={(event) => void save(event)} className="mt-4 space-y-3.5" noValidate>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <Label htmlFor={`edit-name-${instructor.id}`}>Full name</Label>
                    <Input
                      id={`edit-name-${instructor.id}`}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      disabled={pending}
                      aria-invalid={Boolean(errors.name)}
                    />
                    {errors.name ? <FieldError>{errors.name}</FieldError> : null}
                  </div>
                  <div className="min-w-0">
                    <Label htmlFor={`edit-email-${instructor.id}`}>Email address</Label>
                    <Input
                      id={`edit-email-${instructor.id}`}
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={pending}
                      aria-invalid={Boolean(errors.email)}
                    />
                    {errors.email ? <FieldError>{errors.email}</FieldError> : null}
                  </div>
                </div>
                <div className="min-w-0">
                  <Label htmlFor={`edit-password-${instructor.id}`}>New password (optional)</Label>
                  <Input
                    id={`edit-password-${instructor.id}`}
                    type="text"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Leave blank to keep the current password"
                    autoComplete="new-password"
                    disabled={pending}
                    aria-invalid={Boolean(errors.password)}
                  />
                  {errors.password ? (
                    <FieldError>{errors.password}</FieldError>
                  ) : (
                    <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                      Setting one signs this instructor out on every device and asks them to choose their
                      own password on the next sign-in.
                    </p>
                  )}
                </div>
                {serverError ? <Note tone="danger">{serverError}</Note> : null}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={pending}
                    className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-55"
                  >
                    {pending ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                    ) : null}
                    {pending ? "Saving…" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    onClick={closeEdit}
                    disabled={pending}
                    className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </>
          ) : mode === "delete" ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="instructor-edit-title" className="text-[15px] font-semibold text-heading">
                    Delete {instructor.name}'s account?
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                    They lose access to the instructor workspace and their Google connection is removed.
                    Their months must already be reassigned. This cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeEdit}
                  disabled={pending}
                  aria-label="Close"
                  className="press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:border-accent hover:text-heading disabled:opacity-55"
                >
                  <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              {serverError ? <div className="mt-3"><Note tone="danger">{serverError}</Note></div> : null}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void remove()}
                  disabled={pending}
                  className="press inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-4 text-[13px] font-semibold text-danger-contrast disabled:opacity-55"
                >
                  {pending ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {pending ? "Deleting…" : "Delete account"}
                </button>
                <button
                  type="button"
                  onClick={closeEdit}
                  disabled={pending}
                  className="press inline-flex h-10 items-center rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-55"
                >
                  Keep it
                </button>
              </div>
            </>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
