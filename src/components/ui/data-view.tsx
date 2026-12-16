import type { ReactNode } from "react";
import Link from "next/link";
import { LayoutGrid, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ViewMode = "table" | "cards";

/** Read `?view=` — table is the default; anything else falls back to it. */
export function viewOf(value: string | undefined): ViewMode {
  return value === "cards" ? "cards" : "table";
}

export function ViewToggle({
  view,
  hrefFor,
  label = "Layout",
}: {
  view: ViewMode;
  hrefFor: (view: ViewMode) => string;
  label?: string;
}) {
  const options = [
    { key: "table", label: "Table", icon: Table2 },
    { key: "cards", label: "Cards", icon: LayoutGrid },
  ] as const;
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-border bg-surface p-1"
    >
      {options.map((option) => {
        const Icon = option.icon;
        const on = view === option.key;
        return (
          <Link
            key={option.key}
            href={hrefFor(option.key)}
            aria-pressed={on}
            className={cn(
              "press inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold no-underline transition-colors",
              on ? "bg-accent text-accent-contrast" : "text-muted-foreground hover:text-heading",
            )}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}

export function Pager({
  page,
  pages,
  total,
  noun,
  hrefFor,
  className,
}: {
  page: number;
  pages: number;
  total: number;
  noun: string;
  hrefFor: (page: number) => string;
  className?: string;
}) {
  if (pages <= 1) return null;
  const atStart = page <= 1;
  const atEnd = page >= pages;
  return (
    <nav
      className={cn(
        "mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4",
        className,
      )}
      aria-label="Pagination"
    >
      <p className="text-[12px] text-muted-foreground">
        Page {page} of {pages} · {total} {noun}
      </p>
      <div className="flex gap-2">
        <Link
          href={hrefFor(Math.max(1, page - 1))}
          aria-disabled={atStart}
          className={cn(
            "press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold no-underline",
            atStart
              ? "pointer-events-none border-border text-muted-foreground opacity-60"
              : "border-border text-heading hover:border-accent",
          )}
        >
          Previous
        </Link>
        <Link
          href={hrefFor(Math.min(pages, page + 1))}
          aria-disabled={atEnd}
          className={cn(
            "press inline-flex h-9 items-center rounded-lg border px-3 text-[12.5px] font-semibold no-underline",
            atEnd
              ? "pointer-events-none border-border text-muted-foreground opacity-60"
              : "border-border text-heading hover:border-accent",
          )}
        >
          Next
        </Link>
      </div>
    </nav>
  );
}

export type TableCell =
  | ReactNode
  | {
      node: ReactNode;
      className?: string;
    };

export type TableColumn = {
  label: ReactNode;
  className?: string;
};

function cellParts(cell: TableCell): { node: ReactNode; className?: string } {
  if (
    cell &&
    typeof cell === "object" &&
    !Array.isArray(cell) &&
    "node" in cell &&
    Object.keys(cell).every((key) => key === "node" || key === "className")
  ) {
    return cell as { node: ReactNode; className?: string };
  }
  return { node: cell as ReactNode };
}

/**
 * The one table shell for admin and portal listings: a bordered, horizontally
 * scrollable table with a screen-reader caption. Callers build the cells,
 * which keeps row actions (client components) and links untouched.
 */
export function DataTable({
  label,
  columns,
  rows,
  rowClassName,
  className,
}: {
  label: string;
  columns: TableColumn[];
  rows: Array<{ cells: TableCell[]; className?: string }>;
  rowClassName?: string;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 overflow-x-auto rounded-xl border border-border-soft", className)}>
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b border-border bg-surface-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            {columns.map((column, index) => (
              <th
                key={index}
                scope="col"
                className={cn("whitespace-nowrap px-3 py-2.5 font-bold", column.className)}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-soft">
          {rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className={cn("align-middle transition-colors hover:bg-surface-2", rowClassName, row.className)}
            >
              {row.cells.map((cell, cellIndex) => {
                const { node, className: cellClassName } = cellParts(cell);
                return (
                  <td key={cellIndex} className={cn("px-3 py-2.5", cellClassName)}>
                    {node}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
