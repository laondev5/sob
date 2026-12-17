"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, FileText, Link as LinkIcon, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { DataTable, type ViewMode } from "@/components/ui/data-view";
import { deleteMaterialAction, setMaterialPublishedAction } from "@/lib/actions/modules";
import { reportAction, successToast } from "@/lib/toast";
import { cn, formatWat } from "@/lib/utils";
import { MaterialEditorModal, type MaterialDraft, type ModuleOption } from "./material-editor";

export type LibraryRow = {
  id: string;
  moduleId: string;
  title: string;
  kind: MaterialDraft["kind"];
  url: string | null;
  note: string | null;
  filename: string | null;
  bytes: number | null;
  published: boolean;
  createdAt: string;
};

function sizeOf(bytes: number | null) {
  return bytes ? ` · ${(bytes / 1024 / 1024).toFixed(1)} MB` : "";
}

export function MaterialsLibrary({
  rows,
  modules,
  view,
  subtitle,
  moduleHrefBase,
  toolbar,
  footer,
}: {
  rows: LibraryRow[];
  modules: ModuleOption[];
  view: ViewMode;
  subtitle: string;
  /** e.g. `/admin/modules` — the row's month links to `${base}/${moduleId}`. */
  moduleHrefBase: string;
  toolbar: ReactNode;
  footer: ReactNode;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<MaterialDraft | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [menu, setMenu] = useState<{ id: string; top: number; right: number } | null>(null);
  const moduleLabel = new Map(modules.map((option) => [option.id, option.label]));

  function openNew() {
    setEditing(null);
    setEditorOpen(true);
  }

  function openEdit(row: LibraryRow) {
    setEditing({
      id: row.id,
      moduleId: row.moduleId,
      title: row.title,
      kind: row.kind,
      url: row.url ?? "",
      note: row.note ?? "",
      published: row.published,
      filename: row.filename ?? undefined,
      bytes: row.bytes ?? undefined,
    });
    setEditorOpen(true);
  }

  async function togglePublished(row: LibraryRow) {
    const envelope = await setMaterialPublishedAction({ id: row.id, published: !row.published }).catch(() => null);
    if (await reportAction(Promise.resolve(envelope), row.published ? "Material hidden" : "Material published")) {
      router.refresh();
    }
  }

  async function remove(row: LibraryRow) {
    if (!confirm(`Delete "${row.title}"? Students will no longer see it.`)) return;
    const envelope = await deleteMaterialAction({ id: row.id }).catch(() => null);
    if (await reportAction(Promise.resolve(envelope), null)) {
      successToast("Material deleted");
      router.refresh();
    }
  }

  function menuButton(row: LibraryRow) {
    return (
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu(menu?.id === row.id ? null : { id: row.id, top: rect.bottom + 4, right: window.innerWidth - rect.right });
        }}
        className="press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
        aria-label={`Actions for ${row.title}`}
        aria-haspopup="menu"
        aria-expanded={menu?.id === row.id}
      >
        <MoreVertical className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      </button>
    );
  }

  function moduleLink(row: LibraryRow, className: string) {
    return (
      <Link href={`${moduleHrefBase}/${row.moduleId}`} className={cn("block truncate text-accent-strong hover:underline", className)}>
        {moduleLabel.get(row.moduleId) ?? "View month"}
      </Link>
    );
  }

  const menuRow = menu ? rows.find((row) => row.id === menu.id) : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.5rem] leading-tight">Materials</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {toolbar}
          <button
            type="button"
            onClick={openNew}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
            Add material
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card className="p-8">
          <Empty
            icon={<FileText />}
            title="No materials yet"
            hint="Add a file or an external link — students see published materials on their modules page."
          />
        </Card>
      ) : view === "table" ? (
        <DataTable
          label="Materials"
          columns={[
            { label: "Title", className: "min-w-[200px]" },
            { label: "Kind" },
            { label: "Month", className: "min-w-[160px]" },
            { label: "Status" },
            { label: "Created" },
            { label: "", className: "w-12" },
          ]}
          rows={rows.map((row) => ({
            cells: [
              {
                node: (
                  <div className="min-w-0 max-w-[280px]">
                    <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                    {row.note && <span className="block truncate text-[11.5px] text-muted-foreground">{row.note}</span>}
                  </div>
                ),
              },
              {
                node: (
                  <span className="inline-flex max-w-[220px] items-center gap-1.5 text-[12px] text-muted-foreground">
                    {row.kind === "link" ? (
                      <LinkIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {row.kind === "link" ? "Link" : (row.filename ?? "File")}
                      {sizeOf(row.bytes)}
                    </span>
                  </span>
                ),
              },
              { node: <div className="max-w-[240px]">{moduleLink(row, "text-[12px]")}</div> },
              {
                node: (
                  <Badge tone={row.published ? "success" : "neutral"}>{row.published ? "Published" : "Draft"}</Badge>
                ),
              },
              {
                node: (
                  <span className="whitespace-nowrap text-[12px] text-muted-foreground">
                    {formatWat(new Date(row.createdAt), { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                ),
              },
              { node: <div className="flex justify-end">{menuButton(row)}</div> },
            ],
          }))}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <div key={row.id} className="flex h-full flex-col rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                    row.kind === "link" ? "bg-info-soft text-info" : "bg-accent-soft text-accent-strong",
                  )}
                  aria-hidden="true"
                >
                  {row.kind === "link" ? <LinkIcon className="h-4 w-4" strokeWidth={2} /> : <FileText className="h-4 w-4" strokeWidth={2} />}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                    {row.kind === "link" ? "External link" : (row.filename ?? "File")}
                    {sizeOf(row.bytes)}
                  </span>
                </div>
                {menuButton(row)}
              </div>
              {row.note && <p className="mt-2 line-clamp-2 text-[12px] text-muted-foreground">{row.note}</p>}
              <div className="mt-2">{moduleLink(row, "text-[11.5px]")}</div>
              <div className="mt-auto flex items-center justify-between pt-3">
                <Badge tone={row.published ? "success" : "neutral"}>{row.published ? "Published" : "Draft"}</Badge>
                <span className="text-[11px] text-muted-foreground">
                  {formatWat(new Date(row.createdAt), { day: "numeric", month: "short" })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {footer}

      {menu && menuRow
        ? createPortal(
            <>
              <button type="button" aria-label="Close menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setMenu(null)} />
              <div
                role="menu"
                className="fixed z-50 w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
                style={{ top: menu.top, right: menu.right }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    openEdit(menuRow);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-heading transition-colors hover:bg-surface-2"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    void togglePublished(menuRow);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-heading transition-colors hover:bg-surface-2"
                >
                  {menuRow.published ? (
                    <EyeOff className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  )}
                  {menuRow.published ? "Hide from students" : "Publish"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    void remove(menuRow);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-danger transition-colors hover:bg-danger-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Delete
                </button>
              </div>
            </>,
            document.body,
          )
        : null}

      <MaterialEditorModal
        key={editing?.id ?? "new"}
        open={editorOpen}
        initial={editing}
        moduleId={editing?.moduleId ?? ""}
        modules={modules}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setEditorOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
