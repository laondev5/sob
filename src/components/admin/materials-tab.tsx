"use client";

import { useState } from "react";
import { FileText, Link, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Note } from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { deleteMaterialAction, setMaterialPublishedAction } from "@/lib/actions/modules";
import { reportAction, successToast, warnToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { MaterialEditor, type MaterialDraft } from "./material-editor";
import { createPortal } from "react-dom";

/**
 * The materials tab: lists every material on a module, with inline publish toggle,
 * edit, and delete. Opens the material editor as a modal.
 */

export type MaterialRow = {
  id: string;
  title: string;
  kind: "slides" | "reading" | "video" | "scheme" | "link";
  url: string | null;
  note: string | null;
  filename: string | null;
  bytes: number | null;
  published: boolean;
};

export function MaterialsTab({
  moduleId,
  initial,
}: {
  moduleId: string;
  initial: MaterialRow[];
}) {
  const [materials, setMaterials] = useState<MaterialRow[]>(initial);
  const [editing, setEditing] = useState<MaterialDraft | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number } | null>(null);

  function openNew() {
    setEditing({ moduleId, title: "", kind: "slides", url: "", note: "", published: true });
  }

  function openEdit(row: MaterialRow) {
    setEditing({
      id: row.id,
      moduleId,
      title: row.title,
      kind: row.kind,
      url: row.url ?? "",
      note: row.note ?? "",
      published: row.published,
      uploadKey: undefined,
      filename: row.filename ?? undefined,
      bytes: row.bytes ?? undefined,
    });
  }

  function closeEditor() {
    setEditing(null);
  }

  function refresh() {
    // The editor already updated the database; a full revalidate happens server-side.
    // For the local list, we just close and let the user reload if needed.
    setEditing(null);
  }

  async function togglePublished(row: MaterialRow) {
    const envelope = await setMaterialPublishedAction({
      id: row.id,
      published: !row.published,
    }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), null);
    if (ok) {
      setMaterials((current) =>
        current.map((m) => (m.id === row.id ? { ...m, published: !m.published } : m)),
      );
    }
  }

  async function deleteMaterial(row: MaterialRow) {
    if (!confirm(`Delete "${row.title}"? Students will no longer see it.`)) return;
    const envelope = await deleteMaterialAction({ id: row.id }).catch(() => null);
    const ok = await reportAction(Promise.resolve(envelope), null);
    if (ok) {
      setMaterials((current) => current.filter((m) => m.id !== row.id));
      successToast("Material deleted");
    }
  }

  const published = materials.filter((m) => m.published).length;
  const total = materials.length;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[12.5px] text-muted-foreground">
            {total} material{total === 1 ? "" : "s"} · {published} visible to students
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="press inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
          Add material
        </button>
      </div>

      {materials.length === 0 ? (
        <div className="mt-4">
          <Note
            tone="info"
            icon={<FileText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
          >
            No materials yet. Add a file or an external link — students see published materials on their modules page.
          </Note>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border-soft">
          {materials.map((row) => (
            <li key={row.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span
                className={cn(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                  row.kind === "link" ? "bg-info-soft text-info" : "bg-accent-soft text-accent-strong",
                )}
                aria-hidden="true"
              >
                {row.kind === "link" ? (
                  <Link className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <FileText className="h-4 w-4" strokeWidth={2} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                  {row.filename ?? (row.kind === "link" ? "External link" : "File")}
                  {row.bytes ? ` · ${(row.bytes / 1024 / 1024).toFixed(1)} MB` : ""}
                  {row.note ? ` · ${row.note}` : ""}
                </span>
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => togglePublished(row)}
                  className={cn(
                    "press rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors",
                    row.published
                      ? "bg-success-soft text-success hover:bg-success/20"
                      : "bg-muted-soft text-muted-foreground hover:bg-muted",
                  )}
                >
                  {row.published ? "Published" : "Draft"}
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      setMenuOpen(menuOpen === row.id ? null : row.id);
                      setMenuPosition({
                        top: rect.bottom + 4,
                        right: window.innerWidth - rect.right,
                      });
                    }}
                    className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
                    aria-label="More actions"
                  >
                    <MoreVertical className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {menuOpen && menuPosition
        ? createPortal(
            <div
              className="fixed z-50 w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
              style={{ top: menuPosition.top, right: menuPosition.right }}
              onMouseLeave={() => setMenuOpen(null)}
            >
              <button
                type="button"
                onClick={() => {
                  const row = materials.find((m) => m.id === menuOpen);
                  if (row) openEdit(row);
                  setMenuOpen(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-heading transition-colors hover:bg-surface-2"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  const row = materials.find((m) => m.id === menuOpen);
                  if (row) deleteMaterial(row);
                  setMenuOpen(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-danger transition-colors hover:bg-danger-soft"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Delete
              </button>
            </div>,
            document.body,
          )
        : null}

      {editing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <MaterialEditor
              initial={editing}
              moduleId={moduleId}
              onCancel={closeEditor}
              onSaved={refresh}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
