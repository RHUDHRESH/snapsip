import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Coffee, Radio, ScanLine } from "lucide-react";
import "./globals.css";

const displayFont = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["600", "700"],
  display: "swap",
});

const sansFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SnapSip — Menu Shazam & Barista Waste Radar",
  description:
    "Point at any specialty café menu, dial Kick/Sweet/Vibe, and get a 1-tap barista ticket powered by Gemini Multimodal — while streaming live demand to the Barista Waste Radar.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#14100D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${displayFont.variable} ${sansFont.variable} ${monoFont.variable}`}
    >
      <body className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] selection:bg-[var(--accent-crema)] selection:text-[var(--accent-crema-ink)]">
        <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--surface-canvas)]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-crema)] text-[var(--accent-crema-ink)] transition-transform duration-150 group-hover:scale-105">
                <Coffee className="h-5 w-5 stroke-[2.4]" />
              </div>
              <div className="leading-tight">
                <span className="font-display text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                  SnapSip
                </span>
                <span className="block text-xs text-[var(--ink-muted)]">
                  Menu Shazam &amp; Waste Radar
                </span>
              </div>
            </Link>

            <nav aria-label="Primary workspaces" className="flex items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--border-accent)]"
              >
                <ScanLine className="h-4 w-4 text-[var(--accent-crema)]" />
                <span>Customer</span>
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-matcha)]"
              >
                <Radio className="h-4 w-4 text-[var(--accent-matcha)]" />
                <span>Barista Radar</span>
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
