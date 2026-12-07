import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const tones = {
  success: "bg-success-soft text-success",
  gold: "bg-accent-soft text-accent-strong",
  neutral: "bg-neutral-soft text-neutral",
  info: "bg-info-soft text-info",
  danger: "bg-danger-soft text-danger",
  warn: "bg-warning-soft text-warning",
} as const;

type Tone = keyof typeof tones;

export function Badge({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
