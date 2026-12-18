import type { Metadata } from "next";
import { Be_Vietnam_Pro, DM_Mono, Fraunces } from "next/font/google";
import Link from "next/link";
import "./globals.css";

// Both text faces carry Vietnamese, so song titles with diacritics render in one font.
const display = Fraunces({ subsets: ["latin", "vietnamese"], variable: "--font-display", axes: ["opsz", "SOFT"] });
const body = Be_Vietnam_Pro({ subsets: ["latin", "vietnamese"], weight: ["400", "600", "700"], variable: "--font-body" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Piano Quick Start",
  description: "Learn a song one step at a time. The app listens and waits for the right notes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <header className="masthead">
          <Link href="/" className="brand">
            <span className="brand-keys" aria-hidden="true"><i /><i /><i /></span>
            Piano Quick Start
          </Link>
          <nav>
            <Link href="/">Songs</Link>
            <Link href="/songs/new" className="nav-add">Add a song</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
