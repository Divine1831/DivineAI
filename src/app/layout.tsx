import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { AppProviders } from "@/components/providers";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "DIVINE AI — Intelligence Without Limits",
    template: "%s · DIVINE AI",
  },
  description:
    "DIVINE AI is a public artificial intelligence platform to think, learn, research, code, create and accomplish more — one workspace for chat, research, coding, documents, images and memory.",
  keywords: ["DIVINE AI", "AI platform", "AI assistant", "AI research", "AI coding", "document intelligence"],
  openGraph: {
    title: "DIVINE AI — Intelligence Without Limits",
    description: "One intelligent platform to think, learn, research, code, create, and accomplish more.",
    type: "website",
    siteName: "DIVINE AI",
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#080B14" },
    { media: "(prefers-color-scheme: light)", color: "#F5F7FC" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-bg text-text antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
