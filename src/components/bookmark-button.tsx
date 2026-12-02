"use client";

import { useState } from "react";

export type BookmarkItem = {
  provider: "VIEWERS_TUBE" | "YOUTUBE" | "VIMEO" | "DAILYMOTION";
  title: string;
  creator: string;
  canonicalUrl: string;
  videoId?: string;
  description?: string;
  thumbnailUrl?: string;
};

export function BookmarkButton({
  item,
  className = "",
}: {
  item: BookmarkItem;
  className?: string;
}) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function toggleBookmark() {
    if (busy) return;
    setBusy(true);
    setMessage("");

    try {
      if (saved) {
        const response = await fetch("/api/bookmarks", {
          cache: "no-store",
        });

        if (!response.ok) throw new Error("Sign in to manage bookmarks.");

        const data = await response.json();
        const match = data.bookmarks?.find(
          (bookmark: { sourceKey: string }) =>
            bookmark.sourceKey ===
            (item.provider === "VIEWERS_TUBE"
              ? `VIEWERS_TUBE:${item.videoId}`
              : undefined),
        );

        if (match) {
          const remove = await fetch(
            `/api/bookmarks?id=${encodeURIComponent(match.id)}`,
            { method: "DELETE" },
          );
          if (!remove.ok) throw new Error("Could not remove bookmark.");
        }
        setSaved(false);
      } else {
        const response = await fetch("/api/bookmarks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Could not save bookmark.");
        }
        setSaved(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Bookmark action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={toggleBookmark}
        disabled={busy}
        aria-pressed={saved}
        title={saved ? "Remove bookmark" : "Save bookmark"}
        className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm font-semibold text-white transition hover:border-cyan-400/50 hover:text-cyan-300 disabled:opacity-50 ${className}`}
      >
        <span aria-hidden="true">{saved ? "★" : "☆"}</span>
        <span>{busy ? "Saving…" : saved ? "Saved" : "Save"}</span>
      </button>
      {message && <span role="status" className="max-w-48 text-xs text-rose-400">{message}</span>}
    </span>
  );
}
