import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Watch History | Viewers Tube",
  description: "Review your recently watched videos on Viewers Tube.",
robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function PrivateRouteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
