import { Suspense } from "react";
import { SiteNavigation } from "@/components/site-navigation";
import { SiteAudioExperience } from "@/components/site-audio-experience";
import type { Metadata } from "next";
import "./globals.css";
import { ClientErrorReporter } from "@/app/repair-centre/client-error-reporter";

const SITE_ORIGIN = "https://web.adnansajjadnew786.workers.dev";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: "Viewers Tube — Watch · Create · Share",
  description: "Discover extraordinary stories and share your creativity on Viewers Tube, founded by Adnan Sajjad.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><ClientErrorReporter /><SiteAudioExperience /><div className="min-h-screen lg:pl-[var(--vt-sidebar-width,260px)]">{children}</div>      <Suspense fallback={null}><SiteNavigation /></Suspense>
      </body>
    </html>
  );
}
