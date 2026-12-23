import Link from "next/link";
import { MemberPageHeader, MemberPageFooter } from "@/components/member-page-chrome";
import InternalLibraryBrowser from "./internal-library-browser";

export const metadata = {
  title: "Viewers Tube Library",
  description: "Search and browse public videos and Shorts uploaded to Viewers Tube.",
  alternates: { canonical: "/library" },
};

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?: string; ownerType?: string; mediaType?: string }> }) {
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q : "";
  const initialOwnerType = params.ownerType === "ADMIN" || params.ownerType === "CREATOR" ? params.ownerType : "ALL";
  const initialMediaType = params.mediaType === "VIDEOS" || params.mediaType === "SHORTS" ? params.mediaType : "ALL";
  return (
    <>
      <MemberPageHeader variant="account" />
      <main style={{
        minHeight: "100vh", background: "#080b12", color: "#f5f7fb",
        padding: "32px 5%", fontFamily: "Arial, sans-serif",
      }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }}>
          <Link href="/" style={{ color: "#9ba9ff", textDecoration: "none" }}>
            ← Back to Viewers Tube
          </Link>
          <div style={{ marginTop: 28 }}>
            <InternalLibraryBrowser initialQuery={initialQuery} initialOwnerType={initialOwnerType} initialMediaType={initialMediaType} />
          </div>
        </div>
      </main>
      <MemberPageFooter />
    </>
  );
}
