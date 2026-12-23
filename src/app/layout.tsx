import { Suspense } from "react";
import { headers } from "next/headers";
import { SiteNavigation } from "@/components/site-navigation";
import type { Metadata } from "next";
import "./globals.css";
import { ClientErrorReporter } from "@/app/repair-centre/client-error-reporter";
import { AdnanAIAssistant } from "@/components/adnan-ai-assistant";

const SITE_ORIGIN = (() => {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  try {
    const parsed = new URL(configured || "https://web.adnansajjadnew786.workers.dev");
    return parsed.protocol === "https:" ? parsed.origin : "https://web.adnansajjadnew786.workers.dev";
  } catch {
    return "https://web.adnansajjadnew786.workers.dev";
  }
})();

const SEO_STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_ORIGIN}/#website`,
      "url": SITE_ORIGIN,
      "name": "Viewers Tube",
      "description": "Discover extraordinary stories and share your creativity on Viewers Tube.",
      "publisher": { "@id": `${SITE_ORIGIN}/#organization` }
    },
    {
      "@type": "Organization",
      "@id": `${SITE_ORIGIN}/#organization`,
      "name": "Viewers Tube",
      "url": SITE_ORIGIN,
      "logo": `${SITE_ORIGIN}/images/viewers-tube-account-logo.png`,
      "founder": { "@id": `${SITE_ORIGIN}/#person-adnan-sajjad` }
    },
    {
      "@type": "Person",
      "@id": `${SITE_ORIGIN}/#person-adnan-sajjad`,
      "name": "Adnan Sajjad",
      "url": "https://sites.google.com/view/adnan-sajjad",
      "sameAs": [
        "https://gravatar.com/adnansajjadnew786",
        "https://linktr.ee/adnansajjad786",
        "https://campsite.bio/adnansajjad",
        "https://sites.google.com/view/adnan-sajjad",
        "https://adnansajjad786.wordpress.com",
        "https://github.com/AdnanSajjad786",
        "https://adnansajjad786.github.io/portfolio-website/",
        "https://portfolio-website-hjo.pages.dev/",
        "https://profound-piroshki-d24591.netlify.app/",
        "https://portfolio-website-m27l.vercel.app/",
        "https://adnan-sajjad-portfolio-website.web.app/",
        "https://www.linkedin.com/in/adnan-sajjad-b48567262/",
        "https://www.behance.net/adnansajjad2",
        "https://dribbble.com/Adnansajjad786",
        "https://developers.google.com/profile/u/adnan-sajjad",
        "https://www.blogger.com/profile/09356015196666368292",
        "https://www.slideshare.net/AdnanSajjad13",
        "https://www.facebook.com/profile.php?id=61580769429465",
        "https://www.facebook.com/profile.php?id=61563646817562",
        "https://mewe.com/adnan_sajjad",
        "https://x.com/AdnanSajjadnew",
        "https://www.instagram.com/adnansajjad786",
        "https://www.threads.com/@adnansajjad786",
        "https://www.tiktok.com/@adnan.sajjad.addy",
        "https://www.youtube.com/@adnansajjad786",
        "https://www.dailymotion.com/user/adnansajjad786",
        "https://vimeo.com/user219438687",
        "https://www.pinterest.com/adnansajjadnew786",
        "https://www.flickr.com/photos/204864725@N02/",
        "https://www.snapchat.com/add/adnansajjadkhi",
        "https://www.twitch.tv/adnansajjad",
        "https://www.xing.com/profile/Adnan_Sajjad/web_profiles"
      ]
    }
  ]
};


export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: "Viewers Tube | Discover, Watch & Share Videos",
  description: "Discover videos, explore creators, watch stories and share your creativity across Viewers Tube.",
  applicationName: "Viewers Tube",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Viewers Tube",
  },
  icons: {
    icon: "/images/viewers-tube-account-logo.png",
    apple: "/images/viewers-tube-account-logo.png",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_ORIGIN,
    siteName: "Viewers Tube",
    title: "Viewers Tube | Discover, Watch & Share Videos",
    description: "Discover extraordinary stories and share your creativity on Viewers Tube.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Viewers Tube | Discover, Watch & Share Videos",
    description: "Discover extraordinary stories and share your creativity on Viewers Tube.",
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en">
      <body>
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(SEO_STRUCTURED_DATA).replace(/</g, "\\u003c"),
          }}
        />
        <ClientErrorReporter /><div className="min-h-screen lg:pl-[var(--vt-sidebar-width,260px)]">{children}</div>      <Suspense fallback={null}><SiteNavigation /></Suspense>
              <AdnanAIAssistant />
      </body>
    </html>
  );
}
