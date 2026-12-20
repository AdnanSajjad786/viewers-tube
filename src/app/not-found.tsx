import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found | Viewers Tube",
  description: "The requested Viewers Tube page could not be found.",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center bg-[#080b13] px-6 text-center text-white">
      <p className="text-sm font-semibold uppercase tracking-[0.25em] text-cyan-300">404 · Not found</p>
      <h1 className="mt-4 text-3xl font-bold">This page could not be found</h1>
      <p className="mt-3 max-w-lg text-slate-400">
        The page may have moved, the address may be incorrect, or the content may no longer be available.
      </p>
      <Link href="/" className="mt-7 rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950">
        Return to Viewers Tube
      </Link>
    </main>
  );
}
