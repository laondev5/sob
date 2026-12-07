"use client";

import { Check } from "lucide-react";

/**
 * The rules the app actually holds someone to, shown as they type. Used by both
 * account creation and password reset so the two screens cannot drift into asking
 * for different things — a page that demands a capital letter the server never
 * checks is a lie, and one that omits a rule the server enforces wastes the submit.
 */
export function PasswordChecks({ password }: { password: string }) {
  const checks = [
    { label: "At least 10 characters", ok: password.length >= 10 },
    { label: "Not all numbers", ok: /\D/.test(password) },
    { label: "A capital and a lowercase letter", ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
  ];

  return (
    <ul className="mt-2 space-y-1">
      {checks.map((item) => (
        <li
          key={item.label}
          className={`flex items-center gap-1.5 text-[11.5px] ${item.ok ? "text-success" : "text-muted-foreground"}`}
        >
          <span
            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
              item.ok ? "bg-success-soft" : "border border-border bg-surface-2"
            }`}
            aria-hidden="true"
          >
            {item.ok ? <Check className="h-3 w-3" strokeWidth={2.6} /> : null}
          </span>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
