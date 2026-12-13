import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { GuestShell } from "@/components/guest-shell";
import { SessionKeeper } from "@/components/session-keeper";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PickleballWolves | Play sharper",
  description: "Organize your games, track your progress, and find your pack.",
  // Installed to an iPhone home screen, open full-screen like an app.
  appleWebApp: { capable: true, title: "Wolves", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0f1712",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Only decides whether to show the guest bar, so the Supabase session cookie is enough --
  // the proxy and every API check the real session.
  const signedIn = (await cookies()).getAll().some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"));
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {signedIn && <SessionKeeper />}
        <GuestShell signedIn={signedIn}>{children}</GuestShell>
        {/* Vercel Web Analytics: page views, referrers, countries, devices -- cookie-free. Served by
            Vercel once Analytics is enabled for the project (it 404s harmlessly in local dev). */}
        <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
