import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Link as LinkIcon, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Reveal } from "@/components/ui/motion";
import { cn, formatWat } from "@/lib/utils";
import { requireStaff } from "@/lib/session";
import { listMaterialsAction } from "@/lib/actions/modules";
import { pageOf } from "@/lib/pagination";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Materials",
};

export default async function AdminMaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; view?: string; search?: string; moduleId?: string }>;
}) {
  const session = await requireStaff();
  const { page: pageParam, view: viewParam, search, moduleId } = await searchParams;
  const view = viewOf(viewParam);
  const page = pageOf(pageParam);

  const result = await listMaterialsAction({
    page,
    pageSize: 20,
    search,
    moduleId,
  });

  if (!result?.data?.ok) {
    notFound();
  }

  const { rows, pages, total } = result.data.data;

  function hrefForPage(p: number) {
    const params = new URLSearchParams();
    if (p > 1) params.set("page", String(p));
    if (view !== "table") params.set("view", view);
    if (search) params.set("search", search);
    if (moduleId) params.set("moduleId", moduleId);
    return `/admin/materials${params.toString() ? `?${params.toString()}` : ""}`;
  }

  function hrefForView(v: ViewMode) {
    const params = new URLSearchParams();
    if (page > 1) params.set("page", String(page));
    if (v !== "table") params.set("view", v);
    if (search) params.set("search", search);
    if (moduleId) params.set("moduleId", moduleId);
    return `/admin/materials${params.toString() ? `?${params.toString()}` : ""}`;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] leading-tight">Materials</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {total} material{total === 1 ? "" : "s"} across all modules
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ViewToggle view={view} hrefFor={hrefForView} />
          <Link
            href="/admin/materials/new"
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
            Add material
          </Link>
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
            { label: "Module" },
            { label: "Status" },
            { label: "Created" },
            { label: "", className: "w-12" },
          ]}
          rows={rows.map((row) => ({
            cells: [
              {
                node: (
                  <div className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                    {row.note && (
                      <span className="block truncate text-[11.5px] text-muted-foreground">{row.note}</span>
                    )}
                  </div>
                ),
              },
              {
                node: (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    {row.kind === "link" ? (
                      <LinkIcon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    )}
                    {row.kind === "link" ? "Link" : row.filename ?? "File"}
                    {row.bytes ? ` · ${(row.bytes / 1024 / 1024).toFixed(1)} MB` : ""}
                  </span>
                ),
              },
              {
                node: (
                  <Link
                    href={`/admin/modules/${row.moduleId}`}
                    className="text-[12px] text-accent-strong hover:underline"
                  >
                    View module
                  </Link>
                ),
              },
              {
                node: (
                  <Badge tone={row.published ? "success" : "neutral"}>
                    {row.published ? "Published" : "Draft"}
                  </Badge>
                ),
              },
              {
                node: (
                  <span className="text-[12px] text-muted-foreground">
                    {formatWat(new Date(row.createdAt), { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                ),
              },
              {
                node: (
                  <div className="flex justify-end">
                    <Link
                      href={`/admin/materials/${row.id}`}
                      className="press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-accent hover:text-heading"
                      aria-label="Edit material"
                    >
                      <MoreVertical className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  </div>
                ),
              },
            ],
          }))}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row, index) => (
            <Reveal key={row.id} delay={index * 0.03}>
              <Link
                href={`/admin/materials/${row.id}`}
                className="press flex h-full flex-col rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent no-underline"
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                      row.kind === "link" ? "bg-info-soft text-info" : "bg-accent-soft text-accent-strong",
                    )}
                    aria-hidden="true"
                  >
                    {row.kind === "link" ? (
                      <LinkIcon className="h-4 w-4" strokeWidth={2} />
                    ) : (
                      <FileText className="h-4 w-4" strokeWidth={2} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-heading">{row.title}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                      {row.kind === "link" ? "External link" : row.filename ?? "File"}
                      {row.bytes ? ` · ${(row.bytes / 1024 / 1024).toFixed(1)} MB` : ""}
                    </span>
                  </div>
                </div>
                {row.note && (
                  <p className="mt-2 line-clamp-2 text-[12px] text-muted-foreground">{row.note}</p>
                )}
                <div className="mt-auto flex items-center justify-between pt-3">
                  <Badge tone={row.published ? "success" : "neutral"}>
                    {row.published ? "Published" : "Draft"}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    {formatWat(new Date(row.createdAt), { day: "numeric", month: "short" })}
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      )}

      <Pager page={page} pages={pages} total={total} noun="material" hrefFor={hrefForPage} />
    </div>
  );
}
