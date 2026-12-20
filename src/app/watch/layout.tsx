import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'Watch Videos | Viewers Tube',
  description: 'Watch videos and discover creators on Viewers Tube.',
  robots: { index: false, follow: false },
};

export default function RouteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
