"use client";

import { useCallback, useEffect, useState } from "react";

type Playlist = {
  id: string;
  title: string;
  videoIds: string[];
};

export function VideoPlaylistAssignment({ videoId }: { videoId: string }) {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/studio/playlists", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to load playlists.");
      }
      setPlaylists(
        (Array.isArray(data.playlists) ? data.playlists : []).map(
          (playlist: {
            id: string;
            title: string;
            items?: { video?: { id?: string } }[];
          }) => ({
            id: playlist.id,
            title: playlist.title,
            videoIds: (playlist.items || [])
              .map((item) => item.video?.id)
              .filter((id): id is string => typeof id === "string"),
          }),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load playlists.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Start the asynchronous initial playlist fetch.
    void load();
  }, [load]);

  async function toggle(playlist: Playlist, assigned: boolean) {
    if (busyId) return;
    setBusyId(playlist.id);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/playlists/${encodeURIComponent(playlist.id)}/items`,
        {
          method: assigned ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoId }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Could not update playlist.");
      }
      setPlaylists((current) =>
        current.map((item) => {
          if (item.id !== playlist.id) return item;
          const videoIds = assigned
            ? item.videoIds.filter((id) => id !== videoId)
            : item.videoIds.includes(videoId)
              ? item.videoIds
              : [...item.videoIds, videoId];
          return { ...item, videoIds };
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update playlist.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-black/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-semibold text-cyan-200">Playlist assignment</h4>
          <p className="mt-1 text-xs text-slate-400">
            Add or remove this video from your existing playlists. Changes save immediately.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || busyId !== null}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 disabled:opacity-50"
        >
          Refresh playlists
        </button>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-slate-400">Loading your playlists…</p>
      ) : playlists.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">
          No playlists found. Create one in the Playlists tab first.
        </p>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {playlists.map((playlist) => {
            const assigned = playlist.videoIds.includes(videoId);
            return (
              <label
                key={playlist.id}
                className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.025] p-3 text-sm text-slate-200"
              >
                <input
                  type="checkbox"
                  checked={assigned}
                  disabled={busyId !== null}
                  onChange={() => void toggle(playlist, assigned)}
                  className="h-4 w-4 accent-cyan-300"
                />
                <span className="min-w-0 flex-1 break-words">{playlist.title}</span>
                <span className="text-[11px] text-slate-500">
                  {busyId === playlist.id ? "Saving…" : assigned ? "Added" : "Add"}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
