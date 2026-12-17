import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { MaterialsLibrary } from "@/components/admin/materials-library";
import { requireTeaching, roleOf } from "@/lib/session";
import { listMaterialsAction } from "@/lib/actions/modules";
import { materialModuleOptions } from "@/lib/services/teaching";
import { pageOf } from "@/lib/pagination";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Materials",
};

export default async function InstructorMaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; view?: string; search?: string; moduleId?: string }>;
}) {
  const session = await requireTeaching();
  const { page: pageParam, view: viewParam, search, moduleId } = await searchParams;
  const view = viewOf(viewParam);
  const page = pageOf(pageParam);

  const [result, modules] = await Promise.all([
    listMaterialsAction({ page, pageSize: 20, search, moduleId }),
    materialModuleOptions({ id: session.user.id, role: roleOf(session) }),
  ]);
  if (!result?.data?.ok) notFound();
  const { rows, pages, total } = result.data.data;

  function hrefFor(p: number, v: ViewMode) {
    const params = new URLSearchParams();
    if (p > 1) params.set("page", String(p));
    if (v !== "table") params.set("view", v);
    if (search) params.set("search", search);
    if (moduleId) params.set("moduleId", moduleId);
    const query = params.toString();
    return `/instructor/materials${query ? `?${query}` : ""}`;
  }

  return (
    <MaterialsLibrary
      rows={rows}
      modules={modules}
      view={view}
      subtitle={`${total} material${total === 1 ? "" : "s"} on your modules`}
      moduleHrefBase="/instructor/courses"
      toolbar={<ViewToggle view={view} hrefFor={(v) => hrefFor(page, v)} />}
      footer={<Pager page={page} pages={pages} total={total} noun="material" hrefFor={(p) => hrefFor(p, view)} />}
    />
  );
}
