import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Montserrat, Poppins } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { THEME_COOKIE, readTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  // Poppins ships static cuts rather than one variable axis, so the body scale
  // has to name every weight it will actually use.
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "PIGD School of Biodiversity",
    template: "%s · PIGD School of Biodiversity",
  },
  description:
    "A nine-month, live-online programme in biodiversity research, conservation practice and policy — taught by the PIGD School of Biodiversity.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  openGraph: {
    title: "PIGD School of Biodiversity",
    description: "Nine months of live, expert-led training in biodiversity science and conservation.",
    type: "website",
    siteName: "PIGD School of Biodiversity",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f3ea" },
    { media: "(prefers-color-scheme: dark)", color: "#081c14" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    // The font variable classes go on <html>, not <body>: `--font-sans` and
    // `--font-display` are declared on :root and resolve `var(--font-poppins)`
    // / `var(--font-montserrat)` there, so the classes have to be present on the
    // root element or both tokens collapse.
    <html lang="en" className={cn(theme === "dark" && "dark", montserrat.variable, poppins.variable)}>
      <body className="min-h-dvh antialiased">
        <ThemeProvider initialTheme={theme}>
          <a href="#main" className="skip-link">
            Skip to content
          </a>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
