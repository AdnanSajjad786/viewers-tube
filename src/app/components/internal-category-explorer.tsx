"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { VIDEO_CATEGORIES } from "@/lib/video-categories";

type Item = {
  id: string;
  title: string;
  creator: string;
  thumbnail?: string | null;
  category?: string | null;
  isShort?: boolean;
  ownerType?: string;
};

const fieldStyle: React.CSSProperties = {
  width: "100%", minWidth: 0, padding: "11px 12px",
  color: "#f5f7fb", background: "#080f1b",
  border: "1px solid #394860", borderRadius: 9,
};

export default function InternalCategoryExplorer() {
  const [category, setCategory] = useState("");
  const [ownerType, setOwnerType] = useState("ALL");
  const [mediaType, setMediaType] = useState("ALL");
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!category) {
      setItems([]);
      setHasMore(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          category, ownerType, mediaType, page: String(page), limit: "24",
        });
        const response = await fetch(`/api/videos/library?${params}`, {
          cache: "no-store", signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data?.items)) {
          throw new Error("Could not load this category.");
        }
        setItems(current => page === 1 ? data.items : [...current, ...data.items]);
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Category request failed.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [category, ownerType, mediaType, page]);

  function changeFilter(type: "owner" | "media", value: string) {
    setItems([]);
    setPage(1);
    if (type === "owner") setOwnerType(value);
    else setMediaType(value);
  }

  return (
    <section id="internal-categories" style={{
      margin: "28px 0", padding: "22px",
      color: "#f5f7fb", background: "#0c1422",
      border: "1px solid #29364b", borderRadius: 18,
    }}>
      <div style={{ marginBottom: 18 }}>
        <div style={{ color: "#70e5ed", fontSize: 11, fontWeight: 800, letterSpacing: 2 }}>
          VIEWERS TUBE · INTERNAL LIBRARY
        </div>
        <h2 style={{ fontSize: "clamp(22px,3vw,32px)", margin: "7px 0" }}>
          Browse all 42 categories
        </h2>
        <p style={{ color: "#aab2c5", margin: 0 }}>
          Explore videos and Shorts uploaded to Viewers Tube. Select a category to see all matching public content.
        </p>
      </div>

      <div aria-label="42 internal video categories" style={{
        display: "grid",
        gridTemplateColumns: "repeat(10, minmax(0, 1fr))",
        gap: 8,
      }}>
        {VIDEO_CATEGORIES.map((name, index) => (
          <button key={name} type="button"
            aria-pressed={category === name}
            onClick={() => {
              setItems([]);
              setPage(1);
              setCategory(current => current === name ? "" : name);
            }}
            style={{
              minWidth: 0, minHeight: 48, padding: "8px 5px",
              borderRadius: 9, cursor: "pointer",
              border: category === name ? "1px solid #70e5ed" : "1px solid #394860",
              background: category === name ? "#153b49" : "#111a29",
              color: category === name ? "#8cf4fa" : "#e4eaf4",
              fontSize: 12, fontWeight: 700, overflowWrap: "anywhere",
            }}>
            <span style={{ display: "block", opacity: .65, fontSize: 10 }}>{index + 1}</span>
            {name}
          </button>
        ))}
      </div>

      <style>{`
        @media (max-width: 900px) {
          #internal-categories > div[aria-label="42 internal video categories"] {
            grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
          }
        }
        @media (max-width: 520px) {
          #internal-categories > div[aria-label="42 internal video categories"] {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
        }
      `}</style>

      {category && (
        <div style={{
          marginTop: 22, padding: 16, borderRadius: 13,
          background: "#080f1b", border: "1px solid #34445d",
        }}>
          <div style={{
            display: "flex", flexWrap: "wrap", gap: 12,
            alignItems: "center", justifyContent: "space-between",
          }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 21 }}>{category}</h3>
              <p style={{ color: "#aab2c5", margin: "5px 0 0", fontSize: 13 }}>
                All matching public Viewers Tube uploads
              </p>
            </div>
            <Link href={`/library?category=${encodeURIComponent(category)}`}
              style={{ color: "#70e5ed", fontSize: 13 }}>
              Open full Library →
            </Link>
          </div>

          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
            gap: 10, margin: "16px 0",
          }}>
            <select aria-label="Uploader filter" value={ownerType}
              onChange={e => changeFilter("owner", e.target.value)} style={fieldStyle}>
              <option value="ALL">Admin and Creators</option>
              <option value="ADMIN">Admin only</option>
              <option value="CREATOR">Creators only</option>
            </select>
            <select aria-label="Media type filter" value={mediaType}
              onChange={e => changeFilter("media", e.target.value)} style={fieldStyle}>
              <option value="ALL">Videos and Shorts</option>
              <option value="VIDEOS">Videos only</option>
              <option value="SHORTS">Shorts only</option>
            </select>
          </div>

          {error && <p role="alert" style={{ color: "#ffaaaa" }}>{error}</p>}

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,190px),1fr))",
            gap: 13,
          }}>
            {items.map(video => (
              <Link key={video.id}
                href={`/watch?provider=VIEWERS_TUBE&id=${encodeURIComponent(video.id)}`}
                style={{
                  minWidth: 0, overflow: "hidden", borderRadius: 10,
                  border: "1px solid #29364b", background: "#111a29",
                  color: "inherit", textDecoration: "none",
                }}>
                <div style={{ aspectRatio: "16/9", background: "#202b40" }}>
                  {video.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={video.thumbnail} alt="" loading="lazy"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  )}
                </div>
                <div style={{ padding: 10 }}>
                  <strong style={{ display: "block", fontSize: 13 }}>{video.title}</strong>
                  <span style={{ display: "block", color: "#aab2c5", fontSize: 11, marginTop: 6 }}>
                    {video.creator} · {video.ownerType === "ADMIN" ? "Admin" : "Creator"}
                  </span>
                  <span style={{ color: "#70e5ed", fontSize: 11 }}>
                    {video.isShort ? "Short" : "Video"}
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {loading && <p style={{ textAlign: "center", color: "#aab2c5" }}>Loading category content…</p>}
          {!loading && !error && items.length === 0 && (
            <p style={{ textAlign: "center", color: "#aab2c5", padding: 18 }}>
              No matching public uploads in this category yet.
            </p>
          )}
          {hasMore && !loading && (
            <div style={{ textAlign: "center", marginTop: 18 }}>
              <button type="button" onClick={() => setPage(current => current + 1)}
                style={{
                  ...fieldStyle, width: "auto", padding: "12px 24px",
                  cursor: "pointer", fontWeight: 700,
                }}>
                Load more content
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
