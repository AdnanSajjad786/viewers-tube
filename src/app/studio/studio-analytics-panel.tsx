"use client";

import { useEffect, useState } from "react";

type Row = { id: string; title: string; visibility: string; isShort: boolean; status: string; views: number; watchedSeconds: number; likes: number };
type Data = { totals: Record<string, number>; videos: Row[]; note: string };

export function StudioAnalyticsPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/studio/analytics", { cache: "no-store" }).then(async r => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to load analytics.");
      if (active) setData(d);
    }).catch(e => { if (active) setError(e.message || "Unable to load analytics."); });
    return () => { active = false; };
  }, []);
  if (error) return <p role="alert" className="p-5 text-rose-300">{error}</p>;
  if (!data) return <p className="p-5 text-slate-400">Loading your analytics…</p>;
  const labels: [string, string][] = [
    ["Total videos", "videos"], ["Public", "public"], ["Private", "private"],
    ["Unlisted", "unlisted"], ["Shorts", "shorts"], ["Tracked views", "trackedViews"],
    ["Total likes", "likes"],
  ];
  return <section className="space-y-5 p-4 sm:p-6">
    <div><p className="text-xs uppercase tracking-[.2em] text-cyan-300">Channel performance</p>
      <h2 className="text-2xl font-bold text-white">Studio Analytics</h2></div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {labels.map(([label, key]) => <article key={key} className="rounded-xl border border-slate-600/60 bg-slate-950/70 p-4">
        <p className="text-xs text-slate-400">{label}</p><p className="mt-1 text-2xl font-bold text-white">{data.totals[key] ?? 0}</p>
      </article>)}
    </div>
    <article className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-4">
      <p className="text-sm text-slate-400">Tracked watch time</p>
      <p className="text-2xl font-bold text-white">{Math.floor((data.totals.watchedSeconds || 0) / 60)} minutes</p>
    </article>
    <div className="overflow-x-auto rounded-xl border border-slate-700/60">
      <table className="w-full min-w-[620px] text-left text-sm">
        <thead className="bg-slate-900 text-slate-300"><tr><th className="p-3">Video</th><th className="p-3">Visibility</th><th className="p-3">Views</th><th className="p-3">Watch time</th><th className="p-3">Likes</th></tr></thead>
        <tbody>{data.videos.map(v => <tr key={v.id} className="border-t border-slate-800 text-slate-300">
          <td className="p-3">{v.title}{v.isShort ? " · Short" : ""}</td><td className="p-3">{v.visibility}</td>
          <td className="p-3">{v.views}</td><td className="p-3">{Math.floor(v.watchedSeconds / 60)} min</td><td className="p-3">{v.likes}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs leading-relaxed text-slate-500">{data.note}</p>
  </section>;
}
