// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Root layout
import type { Metadata } from "next";
import type { Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Fluctara",
  description: "Adaptive audio entrainment instrument",
  applicationName: "Fluctara",
  manifest: "/manifest.webmanifest",
  // app.fluctara.com is the working application, not a search destination. Its
  // routes are client-rendered shells behind an account, and several of them
  // (verify-email, reset-password, unsubscribe, mail/preferences) are addressed
  // from transactional email and must never surface in a result page. The
  // indexable public surface is fluctara.com; `public/robots.txt` and the
  // host's `X-Robots-Tag` header state the same rule at the other two layers.
  robots: { index: false, follow: false, nocache: true },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-fluctara.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Fluctara",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
  colorScheme: "dark light",
};

// Applies the persisted colour theme before first paint (no flash of the wrong
// theme); the html element carries the data-theme attribute this sets, hence
// suppressHydrationWarning there.
const UI_INIT = `var r=document.documentElement;try{var t=localStorage.getItem("fluctara-theme");if(t)r.setAttribute("data-theme",t);}catch(e){}try{var a=JSON.parse(localStorage.getItem("fluctara_accessibility")||"{}");r.dataset.reduceMotion=a.reducedMotion===true?"true":"false";r.dataset.highContrast=a.highContrast===true?"true":"false";r.dataset.dyslexiaFont=a.dyslexiaFont===true?"true":"false";if(typeof a.fontScale==="number"&&Number.isFinite(a.fontScale)&&a.fontScale>1)r.style.fontSize=Math.min(2,a.fontScale)*100+"%";}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: UI_INIT }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
