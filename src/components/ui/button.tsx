import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-transparent font-semibold transition-colors disabled:pointer-events-none disabled:opacity-55",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-contrast hover:bg-primary-hover",
        gold: "bg-accent text-accent-contrast hover:bg-accent-hover",
        outline: "border-border bg-surface text-heading hover:border-accent hover:bg-surface-2",
        ghost: "bg-transparent text-heading hover:bg-neutral-soft",
        danger: "bg-danger text-danger-contrast hover:opacity-90",
        link: "rounded-none underline decoration-accent/60 underline-offset-4 hover:decoration-accent",
      },
      size: {
        sm: "h-9 px-3.5 text-[13px]",
        md: "h-11 px-5 text-[14.5px]",
        lg: "h-13 px-6 text-[15.5px]",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

export { buttonVariants };
