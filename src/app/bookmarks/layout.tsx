import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Saved Videos | Viewers Tube",
  description: "View and manage your saved videos and collections on Viewers Tube.",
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
