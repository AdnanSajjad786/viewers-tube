import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'Creator Identity Recovery | Viewers Tube',
  description: 'Recover and protect your Viewers Tube creator identity.',
  robots: { index: false, follow: false },
};

export default function RouteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
