import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Your Account | Viewers Tube",
  description: "Manage your Viewers Tube account and personal settings.",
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
