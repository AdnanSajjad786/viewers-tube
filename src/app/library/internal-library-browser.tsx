"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { VIDEO_CATEGORIES } from "@/lib/video-categories";

type LibraryVideo = {
  id: string;
  title: string;
  creator: string;
  thumbnail?: string | null;
  description?: string | null;
  category?: string | null;
  isShort?: boolean;
  ownerType?: string;
  published?: string;
};

export default function InternalLibraryBrowser({ initialQuery = "", initialOwnerType = "ALL", initialMediaType = "ALL" }: { initialQuery?: string; initialOwnerType?: string; initialMediaType?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState("");
  const [ownerType, setOwnerType] = useState(initialOwnerType);
  const [mediaType, setMediaType] = useState(initialMediaType);
  const [applied, setApplied] = useState({
    q: initialQuery,
    category: "",
    ownerType: initialOwnerType,
    mediaType: initialMediaType,
  });
  const [items, setItems] = useState<LibraryVideo[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "24",
        });
        if (applied.q) params.set("q", applied.q);
        if (applied.category) params.set("category", applied.category);
        if (applied.ownerType !== "ALL") params.set("ownerType", applied.ownerType);
        if (applied.mediaType !== "ALL") params.set("mediaType", applied.mediaType);

        const response = await fetch(`/api/videos/library?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data?.items)) {
          throw new Error("The Viewers Tube library could not be loaded.");
        }

        setItems(current => page === 1 ? data.items : [...current, ...data.items]);
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Library request failed.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [applied, page]);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setItems([]);
    setPage(1);
    setApplied({ q: query.trim(), category, ownerType, mediaType });
  }

  return (
    <section style={{ color: "#f5f7fb" }}>
      <header style={{ marginBottom: 24 }}>
        <div style={{ color: "#70e5ed", fontSize: 11, fontWeight: 800, letterSpacing: 2 }}>
          INTERNAL VIEWERS TUBE CONTENT
        </div>
        <h1 style={{ fontSize: "clamp(27px,4vw,42px)", margin: "8px 0" }}>
          Viewers Tube Library
        </h1>
        <p style={{ color: "#aab2c5", margin: 0 }}>
          Search public videos and Shorts uploaded to Viewers Tube. External platforms are not included.
        </p>
      </header>

      <form onSubmit={applyFilters} style={{
        display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
        gap: 12, padding: 16, border: "1px solid #29364b", borderRadius: 14,
        background: "#111a29", marginBottom: 24,
      }}>
        <input
          aria-label="Search internal library"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search titles and descriptions"
          style={fieldStyle}
        />
        <select aria-label="Category" value={category} onChange={event => setCategory(event.target.value)} style={fieldStyle}>
          <option value="">All categories</option>
          {VIDEO_CATEGORIES.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <select aria-label="Uploader type" value={ownerType} onChange={event => setOwnerType(event.target.value)} style={fieldStyle}>
          <option value="ALL">Admin and Creators</option>
          <option value="ADMIN">Admin only</option>
          <option value="CREATOR">Creators only</option>
        </select>
        <select aria-label="Media type" value={mediaType} onChange={event => setMediaType(event.target.value)} style={fieldStyle}>
          <option value="ALL">Videos and Shorts</option>
          <option value="VIDEOS">Videos only</option>
          <option value="SHORTS">Shorts only</option>
        </select>
        <button type="submit" style={{
          border: 0, borderRadius: 9, padding: "12px 18px",
          background: "#70e5ed", color: "#07111a", fontWeight: 800, cursor: "pointer",
        }}>
          Search library
        </button>
      </form>

      {error && <p role="alert" style={{ color: "#ffb5b5" }}>{error}</p>}

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,220px),1fr))",
        gap: 16,
      }}>
        {items.map(video => (
          <Link
            key={video.id}
            href={`/watch?provider=VIEWERS_TUBE&id=${encodeURIComponent(video.id)}`}
            style={{
              color: "inherit", textDecoration: "none", minWidth: 0,
              overflow: "hidden", borderRadius: 12, border: "1px solid #29364b",
              background: "#111a29",
            }}
          >
            <div style={{ aspectRatio: "16/9", background: "#202b40" }}>
              {video.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={video.thumbnail} alt="" loading="lazy"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <div style={{ height: "100%", display: "grid", placeItems: "center", color: "#70e5ed", fontSize: 32 }}>V</div>
              )}
            </div>
            <div style={{ padding: 12 }}>
              <strong style={{ display: "block", lineHeight: 1.4 }}>{video.title}</strong>
              <span style={{ display: "block", color: "#aab2c5", fontSize: 12, marginTop: 6 }}>
                {video.creator} · {video.ownerType === "ADMIN" ? "Admin" : "Creator"}
              </span>
              <span style={{ display: "block", color: "#70e5ed", fontSize: 11, marginTop: 7 }}>
                {video.category || "Uncategorised"} · {video.isShort ? "Short" : "Video"}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {!loading && items.length === 0 && !error && (
        <p style={{ color: "#aab2c5", textAlign: "center", padding: 35 }}>
          No matching public Viewers Tube content was found.
        </p>
      )}
      {loading && <p style={{ color: "#aab2c5", textAlign: "center" }}>Loading library…</p>}
      {hasMore && !loading && (
        <div style={{ textAlign: "center", marginTop: 24 }}>
          <button type="button" onClick={() => setPage(current => current + 1)}
            style={{ ...fieldStyle, cursor: "pointer", padding: "12px 24px" }}>
            Load more videos
          </button>
        </div>
      )}
    </section>
  );
}

const fieldStyle: React.CSSProperties = {
  width: "100%", minWidth: 0, border: "1px solid #394860",
  borderRadius: 9, background: "#080f1b", color: "#f5f7fb",
  padding: "12px", fontSize: 14,
};
