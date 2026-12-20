import type { Metadata } from "next";

export const metadata: Metadata = {
  title: 'Live Studio | Viewers Tube',
  description: 'Manage your Viewers Tube live streaming experience.',
  robots: { index: false, follow: false },
};

export default function RouteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
