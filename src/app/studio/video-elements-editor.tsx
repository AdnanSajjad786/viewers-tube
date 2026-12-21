"use client";

import { useCallback, useEffect, useState } from "react";

type ElementType = "CARD" | "END_SCREEN_VIDEO" | "END_SCREEN_LINK";
type ElementDraft = {
  type: ElementType;
  title: string;
  targetVideoId: string;
  targetUrl: string;
  startSeconds: string;
  durationSeconds: string;
};

const emptyElement = (): ElementDraft => ({
  type: "CARD",
  title: "",
  targetVideoId: "",
  targetUrl: "",
  startSeconds: "30",
  durationSeconds: "10",
});

const field = "mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white";

export function VideoElementsEditor({ videoId }: { videoId: string }) {
  const [items, setItems] = useState<ElementDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/studio/videos/${encodeURIComponent(videoId)}/elements`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load video elements.");
      setItems((data.elements || []).map((item: {
        type: ElementType; title: string; targetVideoId: string | null; targetUrl: string | null;
        startMs: number; durationMs: number;
      }) => ({
        type: item.type,
        title: item.title,
        targetVideoId: item.targetVideoId || "",
        targetUrl: item.targetUrl || "",
        startSeconds: String(item.startMs / 1000),
        durationSeconds: String(item.durationMs / 1000),
      })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load video elements.");
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  useEffect(() => {
    let cancelled = false;

    async function initialLoad() {
      try {
        const response = await fetch(
          `/api/studio/videos/${encodeURIComponent(videoId)}/elements`,
          { cache: "no-store" }
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Could not load video elements.");
        }

        if (cancelled) return;

        setItems((data.elements || []).map((item: {
          type: ElementType;
          title: string;
          targetVideoId: string | null;
          targetUrl: string | null;
          startMs: number;
          durationMs: number;
        }) => ({
          type: item.type,
          title: item.title,
          targetVideoId: item.targetVideoId || "",
          targetUrl: item.targetUrl || "",
          startSeconds: String(item.startMs / 1000),
          durationSeconds: String(item.durationMs / 1000),
        })));
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load video elements.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initialLoad();

    return () => {
      cancelled = true;
    };
  }, [videoId]);

  function update(index: number, patch: Partial<ElementDraft>) {
    setItems(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const elements = items.map(item => ({
        type: item.type,
        title: item.title,
        targetVideoId: item.targetVideoId.trim() || null,
        targetUrl: item.targetUrl.trim() || null,
        startMs: Math.round(Number(item.startSeconds) * 1000),
        durationMs: Math.round(Number(item.durationSeconds) * 1000),
      }));
      if (elements.some(item => !Number.isFinite(item.startMs) || !Number.isFinite(item.durationMs))) {
        throw new Error("Enter valid start times and durations.");
      }
      const response = await fetch(`/api/studio/videos/${encodeURIComponent(videoId)}/elements`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ elements }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save video elements.");
      setMessage(`Saved ${data.count} video card/end-screen element(s).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save video elements.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="md:col-span-2 rounded-xl border border-violet-300/20 bg-black/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-semibold text-violet-200">Video cards and end screens</h4>
          <p className="mt-1 text-xs text-slate-400">Add timed recommendations or links. Target video IDs must refer to ready, viewable videos.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || saving}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 disabled:opacity-50">Reload</button>
      </div>
      {loading ? <p className="py-4 text-sm text-slate-400">Loading elements…</p> : (
        <>
          <div className="mt-4 space-y-3">
            {items.map((item, index) => (
              <div key={index} className="grid gap-3 rounded-lg border border-white/10 p-3 md:grid-cols-2">
                <label className="text-xs text-slate-300">Element type
                  <select className={field} value={item.type}
                    onChange={event => update(index, {
                      type: event.target.value as ElementType,
                      targetVideoId: "",
                      targetUrl: "",
                    })}>
                    <option value="CARD">Timed video card</option>
                    <option value="END_SCREEN_VIDEO">End-screen video</option>
                    <option value="END_SCREEN_LINK">End-screen external link</option>
                  </select>
                </label>
                <label className="text-xs text-slate-300">Display title
                  <input className={field} maxLength={100} value={item.title}
                    onChange={event => update(index, { title: event.target.value })} />
                </label>
                {(item.type === "CARD" || item.type === "END_SCREEN_VIDEO") && (
                  <label className="text-xs text-slate-300">Target Viewers Tube video ID
                    <input className={field} value={item.targetVideoId}
                      onChange={event => update(index, { targetVideoId: event.target.value, targetUrl: "" })}
                      placeholder="Paste a public video ID" />
                  </label>
                )}
                {(item.type === "CARD" || item.type === "END_SCREEN_LINK") && (
                  <label className="text-xs text-slate-300">HTTPS destination URL
                    <input className={field} type="url" value={item.targetUrl}
                      onChange={event => update(index, { targetUrl: event.target.value, targetVideoId: "" })}
                      placeholder="https://example.com" />
                  </label>
                )}
                <label className="text-xs text-slate-300">Show from (seconds)
                  <input className={field} type="number" min="0" max="86400" step="0.1"
                    value={item.startSeconds} onChange={event => update(index, { startSeconds: event.target.value })} />
                </label>
                <label className="text-xs text-slate-300">Duration (seconds)
                  <input className={field} type="number" min="1" max="60" step="1"
                    value={item.durationSeconds} onChange={event => update(index, { durationSeconds: event.target.value })} />
                </label>
                <div className="sm:col-span-2 overflow-hidden rounded-xl border border-violet-300/20 bg-slate-950 p-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-violet-200">Preview · illustrative</p>
                  <div className="relative flex min-h-28 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-gradient-to-br from-slate-800 via-slate-950 to-violet-950 p-4">
                    <span className="absolute left-3 top-2 text-[10px] text-slate-500">VIDEO PREVIEW</span>
                    <div className={`max-w-xs rounded-lg border border-white/20 bg-slate-900/95 p-3 shadow-xl ${
                      item.type === "CARD" ? "ml-auto self-start" : "mx-auto"
                    }`}>
                      <p className="text-[10px] font-semibold uppercase text-violet-300">
                        {item.type === "CARD" ? "Recommended" : item.type === "END_SCREEN_VIDEO" ? "Up next · video" : "Visit link"}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-white">{item.title || "Your display title"}</p>
                      <p className="mt-1 break-all text-[10px] text-slate-400">
                        {item.type === "END_SCREEN_LINK"
                          ? (item.targetUrl || "https://example.com")
                          : (item.targetVideoId || "Target video will appear here")}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-[10px] text-slate-500">
                    Appears from {item.startSeconds || "0"}s for {item.durationSeconds || "0"}s. This is a Studio mock-up, not an exact player screenshot.
                  </p>
                </div>
                <button type="button" onClick={() => setItems(current => current.filter((_, i) => i !== index))}
                  className="justify-self-start rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300">Remove element</button>
              </div>
            ))}
            {items.length === 0 && <p className="text-xs text-slate-500">No video cards or end screens configured.</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={items.length >= 20 || saving}
              onClick={() => setItems(current => [...current, emptyElement()])}
              className="rounded-lg border border-violet-300/30 px-3 py-2 text-xs text-violet-200 disabled:opacity-40">Add element</button>
            <button type="button" onClick={() => void save()} disabled={saving}
              className="rounded-lg bg-violet-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50">
              {saving ? "Saving…" : "Save video elements"}
            </button>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
          {message && <p role="status" className="mt-3 text-sm text-emerald-300">{message}</p>}
        </>
      )}
    </section>
  );
}
