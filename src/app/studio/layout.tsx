import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Creator Studio | Viewers Tube",
  description: "Manage your videos, channel and creator tools in Viewers Tube Studio.",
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
