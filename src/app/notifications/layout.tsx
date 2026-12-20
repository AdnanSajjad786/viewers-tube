import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Notifications | Viewers Tube",
  description: "View your Viewers Tube account and creator notifications.",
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
