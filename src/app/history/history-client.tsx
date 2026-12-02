"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type HistoryItem = {
  id: string;
  progressSeconds: number;
  durationSeconds: number | null;
  watchedAt: string;
  video: {
    id: string;
    title: string;
    thumbnailUrl: string | null;
    channel: { name: string };
  };
};

export default function HistoryClient() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/watch-history", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load history.");
      setItems(data.history || []);
      setPaused(Boolean(data.paused));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Initial API load synchronises the page with saved account history.
    void load();
  }, [load]);

  async function updatePaused(value: boolean) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/watch-history", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update setting.");
      setPaused(data.paused);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update setting.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id?: string) {
    if (!id && !window.confirm("Clear all your watch history? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/watch-history${id ? `?id=${encodeURIComponent(id)}` : ""}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete history.");
      setItems((current) => id ? current.filter((item) => item.id !== id) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete history.");
    } finally {
      setBusy(false);
    }
  }

  const panel: React.CSSProperties = {
    background: "linear-gradient(145deg,rgba(18,29,49,.96),rgba(8,15,29,.98))",
    border: "1px solid rgba(173,202,235,.22)", borderRadius: 16, padding: 20,
  };

  return (
    <main style={{ minHeight: "100vh", padding: "30px max(16px,5vw) 60px", background: "#070d19", color: "#e8f2ff" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <Link href="/" style={{ color: "#9ddcff", textDecoration: "none" }}>← Viewers Tube</Link>
        <header style={{ margin: "24px 0" }}>
          <p style={{ color: "#83d9ee", fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>YOUR LIBRARY</p>
          <h1 style={{ fontSize: "clamp(28px,5vw,42px)", margin: "6px 0", fontWeight: 850 }}>Watch History</h1>
          <p style={{ color: "#a9bad0" }}>Your viewing activity, private to your account.</p>
        </header>

        <section style={{ ...panel, marginBottom: 18, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={paused} disabled={busy} onChange={(e) => void updatePaused(e.target.checked)} />
            <span><strong>Pause watch history</strong><br /><small style={{ color: "#a9bad0" }}>Keep existing entries; stop recording new views.</small></span>
          </label>
          <button type="button" disabled={busy || items.length === 0} onClick={() => void remove()} style={{ padding: "10px 14px", borderRadius: 9, border: "1px solid #a84d66", background: "#421c2b", color: "#ffdce5", cursor: "pointer" }}>
            Clear all history
          </button>
        </section>

        {error && <p role="alert" style={{ color: "#ffaaaa", marginBottom: 14 }}>{error}</p>}
        {loading ? <p style={{ color: "#a9bad0" }}>Loading your history…</p> :
          items.length === 0 ? (
            <section style={{ ...panel, textAlign: "center", padding: 32 }}>
              <h2 style={{ marginTop: 0 }}>No watch history yet</h2>
              <p style={{ color: "#a9bad0" }}>Videos you play on Viewers Tube will appear here.</p>
              <Link href="/#discover" style={{ color: "#9ddcff" }}>Explore videos</Link>
            </section>
          ) : (
            <section style={{ display: "grid", gap: 12 }}>
              {items.map((item) => {
                const percent = item.durationSeconds && item.durationSeconds > 0
                  ? Math.min(100, item.progressSeconds / item.durationSeconds * 100) : 0;
                return (
                  <article key={item.id} style={{ ...panel, display: "grid", gridTemplateColumns: "minmax(110px,190px) 1fr auto", gap: 16, alignItems: "center" }}>
                    <Link href={`/watch?provider=viewers_tube&id=${encodeURIComponent(item.video.id)}`} style={{ display: "block", background: "#101b2b", borderRadius: 10, overflow: "hidden", aspectRatio: "16 / 9" }}>
                      {item.video.thumbnailUrl ? <img src={item.video.thumbnailUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ display: "grid", placeItems: "center", height: "100%", color: "#9ddcff" }}>▶</span>}
                    </Link>
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/watch?provider=viewers_tube&id=${encodeURIComponent(item.video.id)}`} style={{ color: "#e8f2ff", fontWeight: 750, textDecoration: "none" }}>{item.video.title}</Link>
                      <p style={{ color: "#a9bad0", fontSize: 13, margin: "5px 0" }}>{item.video.channel.name} · {new Date(item.watchedAt).toLocaleString()}</p>
                      {item.durationSeconds ? <div style={{ height: 5, background: "#26354a", borderRadius: 9, overflow: "hidden", marginTop: 9 }}><div style={{ width: `${percent}%`, height: "100%", background: "#76d9ec" }} /></div> : null}
                    </div>
                    <button type="button" disabled={busy} onClick={() => void remove(item.id)} aria-label={`Remove ${item.video.title} from history`} style={{ border: "1px solid #53677f", background: "#142238", color: "#dceaff", borderRadius: 8, padding: "8px 10px", cursor: "pointer" }}>Remove</button>
                  </article>
                );
              })}
            </section>
          )
        }
      </div>
    </main>
  );
}
