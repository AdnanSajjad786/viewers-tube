import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In | Viewers Tube",
  description: "Sign in securely to your Viewers Tube account.",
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
