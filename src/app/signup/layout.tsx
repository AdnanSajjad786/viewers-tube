import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Your Account | Viewers Tube",
  description: "Create an account to watch, save and share videos on Viewers Tube.",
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
