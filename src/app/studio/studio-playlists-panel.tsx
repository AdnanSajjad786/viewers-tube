"use client";

import { useCallback, useEffect, useState } from "react";

type Video = { id: string; title: string; thumbnailUrl: string | null; status: string; visibility: string };
type Item = { id: string; video: Video };
type Playlist = { id: string; title: string; description: string | null; visibility: string; items: Item[] };

export function StudioPlaylistsPanel() {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/studio/playlists", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not load playlists.");
      setPlaylists(d.playlists);
      setVideos(d.videos);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load playlists."); }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Request failed.");
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
      return false;
    } finally { setBusy(false); }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (await send("/api/studio/playlists", "POST", { title, description })) {
      setTitle(""); setDescription("");
    }
  }

  return <section className="space-y-5 p-4 sm:p-6">
    <div>
      <h2 className="text-xl font-semibold text-cyan-100">Playlist Manager</h2>
      <p className="mt-1 text-sm text-slate-400">Organize videos from your channel into persistent playlists.</p>
    </div>
    {error && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p>}
    <form onSubmit={create} className="grid gap-3 rounded-xl border border-slate-700 bg-slate-900/60 p-4">
      <h3 className="font-medium text-slate-100">Create a playlist</h3>
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={100} required placeholder="Playlist name" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100" />
      <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} placeholder="Description (optional)" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100" />
      <button disabled={busy} className="w-fit rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-4 py-2 text-sm font-medium text-cyan-100 disabled:opacity-50">Create playlist</button>
    </form>
    {playlists.length === 0 ? <p className="rounded-xl border border-slate-700 p-6 text-center text-sm text-slate-400">No playlists yet. Create your first playlist above.</p> :
      <div className="grid gap-4">
        {playlists.map(p => <article key={p.id} className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-100">{p.title}</h3>
              {p.description && <p className="mt-1 text-sm text-slate-400">{p.description}</p>}
              <p className="mt-1 text-xs text-slate-500">{p.items.length} videos · {p.visibility.toLowerCase()}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => {
                const value = window.prompt("Rename playlist", p.title);
                if (value !== null && value.trim()) void send(`/api/studio/playlists/${p.id}`, "PATCH", { title: value });
              }} className="rounded-md border border-slate-600 px-3 py-1.5 text-xs text-slate-200">Rename</button>
              <button disabled={busy} onClick={() => void send(`/api/studio/playlists/${p.id}`, "PATCH", { visibility: p.visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC" })} className="rounded-md border border-slate-600 px-3 py-1.5 text-xs text-slate-200">{p.visibility === "PUBLIC" ? "Make private" : "Make public"}</button>
              <button disabled={busy} onClick={() => {
                if (window.confirm(`Delete "${p.title}"? The videos themselves will not be deleted.`))
                  void send(`/api/studio/playlists/${p.id}`, "DELETE");
              }} className="rounded-md border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200">Delete</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={selected[p.id] || ""} onChange={e => setSelected(s => ({ ...s, [p.id]: e.target.value }))} className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">
              <option value="">Choose one of your videos</option>
              {videos.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
            <button disabled={busy || !selected[p.id]} onClick={async () => {
              if (await send(`/api/studio/playlists/${p.id}/items`, "POST", { videoId: selected[p.id] }))
                setSelected(s => ({ ...s, [p.id]: "" }));
            }} className="rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-cyan-100 disabled:opacity-40">Add video</button>
          </div>
          {p.items.length > 0 ? <ul className="divide-y divide-slate-800">
            {p.items.map(item => <li key={item.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 truncate text-sm text-slate-200">{item.video.title}</span>
              <button disabled={busy} onClick={() => void send(`/api/studio/playlists/${p.id}/items`, "DELETE", { videoId: item.video.id })} className="shrink-0 text-xs text-rose-300">Remove</button>
            </li>)}
          </ul> : <p className="text-sm text-slate-500">No videos in this playlist yet.</p>}
        </article>)}
      </div>}
  </section>;
}
