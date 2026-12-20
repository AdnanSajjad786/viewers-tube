import type { Metadata } from "next";
import HomepageClient from "./homepage-client";

export const metadata: Metadata = {
  title: "Viewers Tube | Discover, Watch & Share Videos",
  description:
    "Discover videos, explore creators, watch stories and share your creativity across Viewers Tube.",
  alternates: {
    canonical: "/",
  },
};

export default function HomePage() {
  return <HomepageClient />;
}
