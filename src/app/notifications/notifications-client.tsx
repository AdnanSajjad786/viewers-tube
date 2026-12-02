"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Notice = {
  id: string; type: string; title: string; message: string;
  href: string | null; readAt: string | null; createdAt: string;
};

export function NotificationsClient() {
  const [items, setItems] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to load notifications.");
      setItems(d.notifications || []);
      setUnread(d.unread || 0);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load notifications."); }
  }, []);

  useEffect(() => {
    // Initial load synchronises this view with the signed-in user's feed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function action(method: "PATCH" | "DELETE", body: object) {
    setBusy(true);
    try {
      const r = await fetch("/api/notifications", {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Action failed.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs uppercase tracking-[.22em] text-cyan-300">Your account</p>
        <h1 className="text-3xl font-bold text-white">Notifications</h1>
        <p className="text-sm text-slate-400">{unread} unread notifications</p></div>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || unread === 0} onClick={() => action("PATCH", { all: true })}
          className="rounded-xl border border-slate-500/50 px-3 py-2 text-sm text-cyan-200 disabled:opacity-40">Mark all read</button>
        <button disabled={busy || items.length === 0} onClick={() => {
          if (confirm("Delete all your notifications?")) void action("DELETE", { all: true });
        }} className="rounded-xl border border-rose-400/40 px-3 py-2 text-sm text-rose-200 disabled:opacity-40">Clear all</button>
      </div>
    </header>
    {error && <p role="alert" className="rounded-xl border border-rose-500/40 p-3 text-rose-200">{error}</p>}
    {items.length === 0 ? <div className="rounded-2xl border border-slate-600/50 bg-slate-950/60 p-8 text-center text-slate-400">No notifications yet. Real account events will appear here.</div> :
      <div className="space-y-3">{items.map(n => <article key={n.id}
        className={`rounded-2xl border p-4 ${n.readAt ? "border-slate-700/60 bg-slate-950/50" : "border-cyan-400/40 bg-slate-900/90"}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><h2 className="font-semibold text-white">{n.title}</h2>
              {!n.readAt && <span className="rounded-full bg-cyan-400/15 px-2 py-0.5 text-xs text-cyan-200">New</span>}</div>
            <p className="mt-1 text-sm text-slate-300">{n.message}</p>
            <time className="mt-2 block text-xs text-slate-500">{new Date(n.createdAt).toLocaleString()}</time>
            {n.href && <Link className="mt-2 inline-block text-sm text-cyan-300 underline" href={n.href}>Open related page</Link>}
          </div>
          <div className="flex gap-2">
            {!n.readAt && <button disabled={busy} onClick={() => action("PATCH", { id: n.id })} className="text-xs text-cyan-200">Mark read</button>}
            <button disabled={busy} onClick={() => action("DELETE", { id: n.id })} className="text-xs text-rose-300">Delete</button>
          </div>
        </div>
      </article>)}</div>}
  </section>;
}
