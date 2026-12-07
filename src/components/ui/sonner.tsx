"use client";

import { Toaster as SonnerToaster } from "sonner";
import { useTheme } from "@/components/theme-provider";

/**
 * Colour comes from the semantic tokens, so a toast flips with the theme
 * without a second palette to keep in sync.
 */
const toastStyles = {
  "--normal-bg": "var(--surface)",
  "--normal-text": "var(--fg)",
  "--normal-border": "var(--border)",
  "--success-bg": "var(--success-soft)",
  "--success-text": "var(--success-text)",
  "--success-border": "var(--success-text)",
  "--error-bg": "var(--danger-soft)",
  "--error-text": "var(--danger-text)",
  "--error-border": "var(--danger-text)",
  "--warning-bg": "var(--warning-soft)",
  "--warning-text": "var(--warning-text)",
  "--warning-border": "var(--warning-text)",
  "--info-bg": "var(--info-soft)",
  "--info-text": "var(--info-text)",
  "--info-border": "var(--info-text)",
  "--border-radius": "12px",
} as React.CSSProperties;

export function Toaster() {
  const { theme } = useTheme();
  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      closeButton
      style={toastStyles}
      toastOptions={{
        classNames: {
          description: "text-[12.5px]",
        },
        duration: 5_000,
      }}
    />
  );
}
