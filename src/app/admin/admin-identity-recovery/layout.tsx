import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'Admin Identity Recovery | Viewers Tube',
  description: 'Administrative identity recovery and account protection.',
  robots: { index: false, follow: false },
};

export default function RouteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
