import type { Metadata } from "next";
import { DM_Mono, Fraunces, Karla } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const display = Fraunces({ subsets: ["latin"], variable: "--font-display", axes: ["opsz", "SOFT"] });
const body = Karla({ subsets: ["latin"], variable: "--font-body" });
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
