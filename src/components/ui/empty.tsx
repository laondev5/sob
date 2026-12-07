import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The four states every page owes the reader — loading, empty, error, forbidden —
 * share one shape so a blank panel never looks like a broken one. `hint` says what
 * would have filled it, which is the part that stops an empty list reading as a bug.
 */
export function Empty({
  icon,
  title,
  hint,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  hint: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-2 px-5 py-10 text-center",
        className,
      )}
    >
      {icon && <span className="h-10 w-10 text-muted-foreground" aria-hidden="true">{icon}</span>}
      <p className="mt-3 text-[14px] font-semibold text-heading">{title}</p>
      <p className="mx-auto mt-1 max-w-[44ch] text-[12.5px] leading-relaxed text-muted-foreground">
        {hint}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Note({
  tone = "info",
  icon,
  children,
}: {
  tone?: "info" | "warn" | "danger" | "success";
  icon?: ReactNode;
  children: ReactNode;
}) {
  const tones = {
    info: "border-info/35 bg-info-soft",
    warn: "border-warning/35 bg-warning-soft",
    danger: "border-danger/35 bg-danger-soft",
    success: "border-success/35 bg-success-soft",
  } as const;
  return (
    <div className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-[13px] text-heading", tones[tone])}>
      {icon && <span className="mt-0.5 shrink-0" aria-hidden="true">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * A horizontal meter. The number is repeated inside the bar as text because a
 * colour-only fill is unreadable to roughly one reader in twelve.
 */
export function Meter({
  value,
  label,
  suffix,
  size = "md",
}: {
  value: number;
  label?: string;
  suffix?: string;
  size?: "sm" | "md";
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const text = `${clamped}%${suffix ? ` ${suffix}` : ""}`;
  return (
    <div>
      {label && (
        <div className="mb-1 flex items-baseline justify-between gap-2 text-[11.5px] text-muted-foreground">
          <span className="truncate">{label}</span>
          <span className="shrink-0 font-semibold text-heading">{text}</span>
        </div>
      )}
      <div
        className={cn("overflow-hidden rounded-full bg-neutral-soft", size === "sm" ? "h-1.5" : "h-2.5")}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? text}
      >
        <div
          className="h-full rounded-full bg-[color:var(--tint,var(--accent))] transition-[width] duration-500"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
