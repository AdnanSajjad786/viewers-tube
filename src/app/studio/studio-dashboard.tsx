"use client";


import { VIDEO_CATEGORIES } from "@/lib/video-categories";
import { StudioAnalyticsPanel } from "./studio-analytics-panel";
import { StudioCommentsPanel } from "./studio-comments-panel";

import { StudioSettingsPanel } from "./studio-settings-panel";
import { StudioPlaylistsPanel } from "./studio-playlists-panel";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { VideoUploadForm } from "../account/video-upload-form";
import { StudioUploadRecovery } from "@/components/studio-upload-recovery";
import dynamic from "next/dynamic";

const StudioLivePanel = dynamic(
  () => import("./studio-live-panel").then((module) => module.StudioLivePanel),
  {
    ssr: false,
    loading: () => <div className="p-6 text-sm text-slate-400">Loading live studio…</div>,
  }
);
import { StudioPodcastsPanel } from "./studio-podcasts-panel";
import { StudioPromotionsPanel } from "./studio-promotions-panel";
import { StudioWorkspacePanel } from "./studio-workspace-panel";
import { VideoPlaylistAssignment } from "./video-playlist-assignment";
import { VideoCaptionsEditor } from "./video-captions-editor";
import { VideoElementsEditor } from "./video-elements-editor";
import { ProfilePictureUploader } from "@/components/profile-picture-uploader";

type VideoItem = {
  id: string;
  title: string;
  description: string | null;
  hashtags: string[];
  videoTags: string[];
  collaborators: string[];
  isShort: boolean;
  status: string;
  visibility: string;
  scheduledAt: string | null;
  scheduledVisibility: string | null;
  language: string | null;
  category: string | null;
  thumbnailUrl: string | null;
  audience: string;
  ageRestricted: boolean;
  paidPromotion: boolean;
  brandPartnership: boolean;
  aiDisclosure: boolean;
  recordingDate: string | null;
  recordingLocation: string | null;
  license: string;
  embeddingAllowed: boolean;
  notificationsEnabled: boolean;
  remixAllowed: boolean;
  commentsEnabled: boolean;
  createdAt: string;
  ownerName: string;
  channelName: string;
  storageLabel: string;
  renditionCount: number;
  renditionHeights: number[];
  commentCount: number;
  likeCount: number;
  transcodeJob: { status: string } | null;
  canResumeUpload: boolean;
};

const tabs = ["Videos", "Shorts", "Live", "Posts", "Playlists", "Podcasts", "Promotions", "Collaborations", "Ideas", "Analytics", "Comments", "Settings"];

const sectionSlugs: Record<string, string> = {
  Videos: "videos",
  Shorts: "shorts",
  Live: "live",
  Posts: "posts",
  Playlists: "playlists",
  Podcasts: "podcasts",
  Promotions: "promotions",
  Collaborations: "collaborations",
  Ideas: "ideas",
  Analytics: "analytics",
  Comments: "comments",
  Settings: "settings",
};

function tabFromPath(path: string) {
  const slug = path.split("/").filter(Boolean).at(-1);
  return tabs.find((name) => sectionSlugs[name] === slug) || "Videos";
}


export function StudioDashboard({ role, displayName, image }: { role: string; displayName: string; image?: string | null }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [videoCount, setVideoCount] = useState(0);
  const [shortCount, setShortCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("Videos");

  function navigateToTab(name: string) {
    const slug = sectionSlugs[name];
    if (!slug) return;
    setTab(name);
    router.push(`/studio/${slug}`);
  }
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("ALL");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [thumbnailPreviews, setThumbnailPreviews] = useState<Record<string, string>>({});
  const [thumbnailStatuses, setThumbnailStatuses] = useState<Record<string, string>>({});

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await fetch("/api/studio/videos?limit=100", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        const diagnostic = typeof data.diagnostic === "string" ? data.diagnostic : "";
        throw new Error(
          [data.error || "Could not load videos.",
           process.env.NODE_ENV !== "production" ? diagnostic : ""]
            .filter(Boolean).join(" — ")
        );
      }
      if (!Array.isArray(data.videos)) {
        throw new Error("The Studio video response was invalid.");
      }
      setVideos(data.videos);
      setTotalCount(Number.isFinite(data.totalCount) ? data.totalCount : data.videos.length);
      setVideoCount(Number.isFinite(data.videoCount) ? data.videoCount : data.videos.filter((v: VideoItem) => !v.isShort).length);
      setShortCount(Number.isFinite(data.shortCount) ? data.shortCount : data.videos.filter((v: VideoItem) => v.isShort).length);
      setNextCursor(typeof data.nextCursor === "string" ? data.nextCursor : null);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Studio.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;

    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        limit: "100",
        cursor: nextCursor,
      });
      const response = await fetch(`/api/studio/videos?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not load older videos.");
      }
      if (!Array.isArray(data.videos)) {
        throw new Error("The Studio video response was invalid.");
      }

      setVideos(current => {
        const existing = new Set(current.map(video => video.id));
        return [
          ...current,
          ...data.videos.filter((video: VideoItem) => !existing.has(video.id)),
        ];
      });
      setTotalCount(Number.isFinite(data.totalCount) ? data.totalCount : totalCount);
      setVideoCount(Number.isFinite(data.videoCount) ? data.videoCount : videoCount);
      setShortCount(Number.isFinite(data.shortCount) ? data.shortCount : shortCount);
      setNextCursor(typeof data.nextCursor === "string" ? data.nextCursor : null);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load older videos.");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => { void load(); }, [load]);

  // Refresh upload/transcoding status without resetting the loading screen.
  // This covers both Videos and Shorts while Studio is visible.
  useEffect(() => {
    let active = true;
    let inFlight = false;

    const refreshQuietly = async () => {
      if (!active || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        await load(true);
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => {
      void refreshQuietly();
    }, 10_000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [load]);

  // Keep the selected section synchronized with direct URLs and browser history.
  useEffect(() => {
    const requestedTab = searchParams.get("tab");
    const nextTab =
      requestedTab && tabs.includes(requestedTab)
        ? requestedTab
        : tabFromPath(pathname);

    setTab(nextTab);
  }, [pathname, searchParams]);

  const filtered = useMemo(() => videos.filter((video) => {
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [video.title, video.description, video.channelName, video.ownerName, ...(video.videoTags || []), ...(video.collaborators || [])]
      .some((value) => value?.toLowerCase().includes(term));
    const matchesType = tab === "Shorts" ? video.isShort : tab === "Videos" ? !video.isShort : true;
    return matchesSearch && matchesType &&
      (visibility === "ALL" || video.visibility === visibility);
  }), [videos, search, visibility, tab]);

  async function saveVideo(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch(`/api/studio/videos/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.get("title"),
          description: form.get("description"),
          hashtags: form.get("hashtags"),
          videoTags: form.get("videoTags"),
          collaborators: form.get("collaborators"),
          thumbnailUrl: form.get("thumbnailUrl"),
          category: String(form.get("customCategory") || "").trim() || form.get("category"),
          language: form.get("language"),
          visibility: form.get("visibility"),
          scheduledAt: form.get("scheduledAt") ? new Date(String(form.get("scheduledAt"))).toISOString() : "",
          isShort: form.get("isShort") === "on",
          audience: form.get("audience"),
          ageRestricted: form.get("ageRestricted") === "on",
          paidPromotion: form.get("paidPromotion") === "on",
          brandPartnership: form.get("brandPartnership") === "on",
          aiDisclosure: form.get("aiDisclosure") === "on",
          recordingDate: form.get("recordingDate"),
          recordingLocation: form.get("recordingLocation"),
          license: form.get("license"),
          embeddingAllowed: form.get("embeddingAllowed") === "on",
          notificationsEnabled: form.get("notificationsEnabled") === "on",
          remixAllowed: form.get("remixAllowed") === "on",
          commentsEnabled: form.get("commentsEnabled") === "on",
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        window.alert(data.error || "Could not save video.");
        return;
      }

      setExpanded(null);
      await load();
    } catch {
      window.alert("Could not save video because the request failed. Check your connection and try again.");
    }
  }

  async function uploadCustomThumbnail(file: File, id: string) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      window.alert("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      window.alert("Thumbnail must be smaller than 5 MB.");
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setThumbnailPreviews(current => ({ ...current, [id]: localPreview }));
    setThumbnailStatuses(current => ({ ...current, [id]: "Uploading thumbnail..." }));

    try {
      const body = new FormData();
      body.append("thumbnail", file);

      const response = await fetch(
        `/api/studio/videos/${encodeURIComponent(id)}/thumbnail`,
        { method: "POST", body }
      );
      const data = await response.json();

      if (!response.ok || typeof data.thumbnailUrl !== "string") {
        throw new Error(data.error || "Thumbnail upload failed.");
      }

      const thumbnailInput = document.getElementById(
        `thumbnail-url-${id}`
      ) as HTMLInputElement | null;

      if (thumbnailInput) thumbnailInput.value = data.thumbnailUrl;

      URL.revokeObjectURL(localPreview);
      setThumbnailPreviews(current => ({
        ...current,
        [id]: data.thumbnailUrl,
      }));
      setThumbnailStatuses(current => ({
        ...current,
        [id]: "Thumbnail uploaded and saved. Use Save changes for other video details.",
      }));

      await load();
    } catch (error) {
      URL.revokeObjectURL(localPreview);
      setThumbnailPreviews(current => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setThumbnailStatuses(current => ({
        ...current,
        [id]: error instanceof Error ? error.message : "Thumbnail upload failed.",
      }));
    }
  }

  async function rollbackPublishing(id: string, title: string) {
    if (!window.confirm(`Restore the previous publishing visibility and schedule for "${title}"?`)) return;
    const response = await fetch(`/api/studio/videos/${encodeURIComponent(id)}/publishing-history`, { method: "POST" });
    const data = await response.json();
    if (!response.ok) {
      window.alert(data.error || "Could not restore publishing settings.");
      return;
    }
    window.alert("Previous publishing settings restored.");
    await load();
  }

  async function deleteVideo(id: string, title: string) {
    if (!window.confirm(`Permanently delete "${title}" and its files from its connected Backblaze bucket? This cannot be undone.`)) return;

    try {
      const response = await fetch(`/api/studio/videos/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        window.alert(data.error || "Video deletion failed.");
        return;
      }

      setVideos(current => current.filter(video => video.id !== id));
      setExpanded(current => current === id ? null : current);
    } catch {
      window.alert("Video deletion request failed. Check your connection before retrying.");
    }
  }

  return (
    <main className="vt-studio-shell vt-depth-studio relative isolate min-h-screen overflow-hidden bg-[#151914] px-3 py-6 text-white sm:px-6 lg:px-8">
      <div className="relative mx-auto max-w-[1500px]">
        <header className="vt-studio-header mb-7 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/10 bg-white/[0.045] px-4 py-5 shadow-[0_20px_70px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.22em] text-cyan-300"><span className="studio-brand-lockup">
                  <Image
                    src="/images/viewers-tube-studio-logo-1.png"
                    alt="Viewers Tube official logo"
                    width={48}
                    height={48}
                    className="studio-brand-logo studio-brand-logo-primary"
                    priority
                  />

                  <span>VIEWERS TUBE / STUDIO</span>
                </span></p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{role === "ADMIN" ? "Admin Studio" : "Creator Studio"}</h1>
            <p className="mt-1 text-sm text-slate-400">Welcome, {displayName}. Your content workspace.</p>
            <div className="mt-4"><ProfilePictureUploader initialImage={image} displayName={displayName} /></div>
          </div>
          <nav className="flex flex-wrap gap-2 text-sm">
            <Link href="/" className="rounded-lg border border-white/15 px-3 py-2 hover:bg-white/10">Explore</Link>
            <Link href="/account" className="rounded-lg border border-white/15 px-3 py-2 hover:bg-white/10">Account</Link>
            <Link href="/studio/social" className="rounded-lg border border-cyan-300/30 px-3 py-2 text-cyan-200 hover:bg-cyan-300/10">Social Connections</Link>
            <Link href="/repair-centre" className="rounded-lg border border-cyan-300/30 px-3 py-2 text-cyan-200 hover:bg-cyan-300/10">Repair Centre</Link>
            {role === "ADMIN" ? (
              <Link href="/admin/admin-identity-recovery" className="rounded-lg border border-emerald-300/30 px-3 py-2 text-emerald-200 hover:bg-emerald-300/10">Admin Identity Recovery</Link>
            ) : (
              <Link href="/creator/creator-identity-recovery" className="rounded-lg border border-cyan-300/30 px-3 py-2 text-cyan-200 hover:bg-cyan-300/10">Creator Identity Recovery</Link>
            )}
            {role === "ADMIN" && <Link href="/admin" className="rounded-lg border border-white/15 px-3 py-2 hover:bg-white/10">Admin dashboard</Link>}
          </nav>
        </header>

        <section className="vt-studio-metrics mb-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Total videos", totalCount],
            ["Public", videos.filter(v => v.visibility === "PUBLIC").length],
            ["Processing", videos.filter(v => v.status === "PROCESSING").length],
            ["Comments", videos.reduce((n, v) => n + v.commentCount, 0)],
          ].map(([label, value]) => (
            <div key={label} className="vt-studio-stat group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.09] to-white/[0.025] p-4 shadow-[0_12px_35px_rgba(0,0,0,0.2)] backdrop-blur-lg transition duration-300 hover:-translate-y-1 hover:border-cyan-300/30 hover:shadow-[0_18px_45px_rgba(8,145,178,0.12)]">
              <p className="text-xs text-slate-400">{label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
            </div>
          ))}
        </section>

        <section aria-label="Creator command centre overview" className="vt-studio-hero relative mb-6 overflow-hidden rounded-3xl border border-cyan-300/15 bg-gradient-to-br from-[#14263b]/95 via-[#111a30]/95 to-[#21163b]/90 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:p-7">
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-1/3 h-56 w-56 rounded-full bg-violet-500/10 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[.28em] text-cyan-300">Creator command centre</p>
              <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Your creative world, in one place.</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Manage your uploads, organise your channel, and keep your publishing workflow moving.</p>
              <p className="mt-3 text-xs text-slate-400">Workspace status · {loading ? "Refreshing your content…" : error ? "Attention needed" : "Studio ready"}</p>
            </div>
            <div className="relative flex flex-wrap gap-2">
              <Link href="#studio-content" className="rounded-xl border border-cyan-200/30 bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-950/30 transition duration-200 hover:-translate-y-1 hover:bg-cyan-200">Manage content ↓</Link>
              <Link href="/bookmarks" className="rounded-xl border border-white/15 bg-white/[0.07] px-4 py-3 text-sm font-semibold text-white transition duration-200 hover:-translate-y-1 hover:bg-white/15">My bookmarks</Link>
              <Link href="/account" className="rounded-xl border border-white/15 bg-white/[0.07] px-4 py-3 text-sm font-semibold text-white transition duration-200 hover:-translate-y-1 hover:bg-white/15">Account settings</Link>
            </div>
          </div>
        </section>







        <section id="studio-upload" className="vt-studio-upload mb-8 overflow-hidden rounded-3xl border border-cyan-200/10 bg-gradient-to-br from-[#111d30]/95 to-[#101323]/95 shadow-[0_24px_75px_rgba(0,0,0,0.3)] backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div>
              <h2 className="text-lg font-bold">Upload content</h2>
              <p className="text-xs text-slate-400">Add details first, then upload directly to your verified Backblaze storage.</p>
            </div>
            <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs text-cyan-200">Secure upload</span>
          </div>
          <div className="p-4 sm:p-5"><VideoUploadForm /></div>
        </section>

        <section id="studio-content" className="vt-studio-content scroll-mt-24 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#111b2c]/95 to-[#0d1423]/95 shadow-[0_25px_85px_rgba(0,0,0,0.34)] backdrop-blur-xl">
          <div className="border-b border-white/10 bg-white/[0.025] px-4 pt-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Channel content</h2>
                <p className="mt-1 text-xs text-slate-400">{role === "ADMIN" ? "Manage platform uploads" : "Manage your channel uploads"}</p>
              </div>
              <button onClick={() => void load()} className="rounded-xl border border-cyan-200/20 bg-cyan-300/[0.07] px-4 py-2.5 text-sm font-semibold text-cyan-100 transition hover:-translate-y-0.5 hover:bg-cyan-300/15">↻ Refresh content</button>
            </div>
            <div role="tablist" aria-label="Studio content sections" className="mt-5 flex gap-2 overflow-x-auto pb-1">
              {tabs.map((name) => (
                <button key={name} type="button" aria-current={tab === name ? "page" : undefined} onClick={() => navigateToTab(name)} className={`shrink-0 rounded-xl border px-4 py-2.5 text-sm transition duration-200 ${tab === name ? "border-cyan-300/40 bg-cyan-300/10 font-bold text-cyan-200 shadow-[0_5px_20px_rgba(34,211,238,0.08)]" : "border-transparent bg-white/[0.025] text-slate-400 hover:border-white/10 hover:bg-white/[0.07] hover:text-white"}`}>
                  {name}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link
                href="/studio/live/agents"
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-300/20"
              >
                <span aria-hidden="true">▣</span>
                Live Agents
              </Link>
            </div>
          </div>

          {tab === "Videos" || tab === "Shorts" ? <>
            <div
              aria-label="Content library category counts"
              className="grid grid-cols-3 gap-3 border-b border-white/10 p-4"
            >
              {[
                ["Videos", videoCount],
                ["Shorts", shortCount],
                ["Total library", totalCount],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-white">{value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-4">
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder={tab === "Shorts" ? "Search Shorts..." : "Search videos..."} className="min-w-[190px] flex-1 rounded-lg border border-white/10 bg-[#090f1d] px-3 py-2 text-sm outline-none focus:border-cyan-300/60" />
              <select value={visibility} onChange={e => setVisibility(e.target.value)} className="rounded-lg border border-white/10 bg-[#090f1d] px-3 py-2 text-sm">
                <option value="ALL">All visibility</option>
                <option value="PUBLIC">Public</option>
                <option value="UNLISTED">Unlisted</option>
                <option value="PRIVATE">Private</option>
              </select>
              <span className="text-xs text-slate-400">
                {filtered.length} matching {tab === "Shorts"
                  ? (filtered.length === 1 ? "Short" : "Shorts")
                  : (filtered.length === 1 ? "video" : "videos")}
              </span>
            </div>

            {error && <p role="alert" className="m-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
            {loading ? <p className="p-8 text-sm text-slate-400">Loading content…</p> :
              filtered.length === 0 ? <div className="p-10 text-center"><p className="font-semibold">No videos found</p><p className="mt-1 text-sm text-slate-400">Upload a video or adjust your search and filters.</p></div> :
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-white/[0.025] text-xs text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Video</th>
                      {role === "ADMIN" && <th className="px-3 py-3 font-medium">Channel</th>}
                      <th className="px-3 py-3 font-medium">Notices / status</th>
                      <th className="px-3 py-3 font-medium">Visibility</th>
                      <th className="px-3 py-3 font-medium">Date</th>
                      <th className="px-3 py-3 text-right font-medium">Views</th>
                      <th className="px-3 py-3 text-right font-medium">Comments</th>
                      <th className="px-4 py-3 text-right font-medium">Likes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {filtered.map(video => (
                      <tr key={video.id} className="align-top transition-colors duration-200 hover:bg-cyan-300/[0.035]">
                        <td className="max-w-[430px] px-4 py-3">
                          <button onClick={() => setExpanded(expanded === video.id ? null : video.id)} className="flex w-full items-start gap-3 text-left">
                            <div className="relative h-[68px] w-[120px] shrink-0 overflow-hidden rounded-md bg-slate-800">
                              {video.thumbnailUrl && <Image src={video.thumbnailUrl} alt="" width={120} height={68} unoptimized className="h-full w-full object-cover" />}
                              {!video.thumbnailUrl && <div className="flex h-full items-center justify-center text-xs text-slate-500">No thumbnail</div>}
                            </div>
                            <div className="min-w-0">
                              <p className="line-clamp-2 font-semibold text-white">{video.title}</p>
                              <p className="mt-1 line-clamp-2 text-xs text-slate-400">{video.description || "No description"}</p>
                              <p className="mt-1 text-[11px] text-cyan-300">{expanded === video.id ? "Close details ↑" : "Edit details ↓"}</p>
                            </div>
                          </button>
                        </td>
                        {role === "ADMIN" && <td className="px-3 py-4 text-xs text-slate-300">{video.channelName}<p className="mt-1 text-slate-500">{video.ownerName}</p></td>}
                        <td className="px-3 py-4">
                          <span className={`rounded-full px-2 py-1 text-[11px] ${video.status === "READY" ? "bg-emerald-400/10 text-emerald-300" : video.status === "FAILED" ? "bg-red-400/10 text-red-300" : "bg-amber-300/10 text-amber-200"}`}>{video.status}</span>
                          <p className="mt-2 text-[11px] text-slate-500">{video.transcodeJob?.status || "No job"} · {video.renditionCount} qualities</p>
                          {video.renditionHeights.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {video.renditionHeights.map((height) => (
                                <span key={height} className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-600">{height}p ready</span>
                              ))}
                            </div>
                          )}
                          {video.canResumeUpload && (
                            <StudioUploadRecovery
                              videoId={video.id}
                              onComplete={() => void load(true)}
                            />
                          )}
                        </td>
                        <td className="px-3 py-4 text-xs text-slate-300">
                          {video.scheduledAt ? (
                            <span className="text-amber-300">
                              Scheduled · {video.scheduledVisibility || "PUBLIC"}
                              <span className="mt-1 block text-[11px] text-slate-400">
                                {new Date(video.scheduledAt).toLocaleString()}
                              </span>
                            </span>
                          ) : video.visibility}
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 text-xs text-slate-400">{new Date(video.createdAt).toLocaleDateString()}</td>
                        <td className="px-3 py-4 text-right text-xs text-slate-500">Not tracked</td>
                        <td className="px-3 py-4 text-right text-xs tabular-nums">{video.commentCount}</td>
                        <td className="px-4 py-4 text-right text-xs tabular-nums">{video.likeCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            }

            {nextCursor && (
              <div className="flex flex-wrap items-center justify-center gap-3 border-t border-white/10 p-5">
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-5 py-3 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingMore ? "Loading older videos..." : "Load more videos"}
                </button>
                <span className="text-xs text-slate-400">
                  {videos.length} of {totalCount} videos loaded
                </span>
              </div>
            )}

            {expanded && videos.some(v => v.id === expanded) && (() => {
              const video = videos.find(v => v.id === expanded)!;
              return <div className="border-t border-cyan-300/20 bg-[#0b1322] p-4 sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div><h3 className="font-bold">Edit {video.isShort ? "Short" : "video"} details</h3><p className="text-xs text-slate-400">Changes are saved to this video.</p></div>
                  <button onClick={() => setExpanded(null)} className="text-sm text-slate-400 hover:text-white">Close ×</button>
                </div>
                <form onSubmit={e => void saveVideo(e, video.id)} className="grid gap-3 md:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm text-slate-200 md:col-span-2">
                    <input name="isShort" type="checkbox" defaultChecked={video.isShort}
                      className="h-4 w-4 accent-cyan-300" />
                    <span>Manage as a Short</span>
                    <span className="text-xs text-slate-500">Appears in the Shorts Studio list</span>
                  </label>
                  <label className="text-xs text-slate-300 md:col-span-2">Title
                    <input name="title" required maxLength={180} defaultValue={video.title} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                  </label>
                  <label className="text-xs text-slate-300 md:col-span-2">Description
                    <textarea name="description" rows={4} maxLength={5000} defaultValue={video.description || ""} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                  </label>
                  <label className="text-xs text-slate-300 md:col-span-2">Thumbnail URL (HTTPS or uploaded image)
                    <input
                      id={`thumbnail-url-${video.id}`}
                      name="thumbnailUrl"
                      type="text"
                      maxLength={2048}
                      defaultValue={
                        video.thumbnailUrl?.startsWith("http") ||
                        video.thumbnailUrl?.startsWith("/api/studio/videos/")
                          ? video.thumbnailUrl
                          : ""
                      }
                      placeholder="https://example.com/thumbnail.jpg"
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white"
                    />
                    <span className="mt-1 block text-[11px] text-slate-500">
                      Upload a JPEG, PNG, or WebP image (maximum 5 MB), or enter an HTTPS image URL.
                    </span>
                  </label>
                  <section className="md:col-span-2 rounded-xl border border-white/10 bg-[#101727] p-3">
                    <label className="block text-xs font-semibold text-slate-200">
                      Upload custom thumbnail
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="mt-2 block w-full text-sm text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-cyan-300 file:px-3 file:py-2 file:font-semibold file:text-slate-950"
                        onChange={event => {
                          const file = event.currentTarget.files?.[0];
                          event.currentTarget.value = "";
                          if (file) void uploadCustomThumbnail(file, video.id);
                        }}
                      />
                    </label>
                    <p className="mt-2 text-xs text-slate-400" role="status">
                      {thumbnailStatuses[video.id] || "Choose an image to preview and upload it to verified video storage."}
                    </p>
                    {(thumbnailPreviews[video.id] || video.thumbnailUrl) && (
                      <div className="mt-3 max-w-sm overflow-hidden rounded-lg border border-white/10">
                        <Image
                          src={thumbnailPreviews[video.id] || video.thumbnailUrl!}
                          alt={`Thumbnail preview for ${video.title}`}
                          width={640}
                          height={360}
                          unoptimized
                          className="aspect-video w-full object-cover"
                        />
                      </div>
                    )}
                  </section>
                  <label className="text-xs text-slate-300 md:col-span-2">Video tags (comma or space separated)
                    <textarea name="videoTags" rows={2} maxLength={10000} defaultValue={(video.videoTags || []).join(", ")} placeholder="tutorial, technology, learning" className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                    <span className="mt-1 block text-[11px] text-slate-500">Up to 100 searchable tags. These are separate from hashtags.</span>
                  </label>
                  <label className="text-xs text-slate-300 md:col-span-2">Collaborators (comma separated)
                    <input name="collaborators" maxLength={5000} defaultValue={(video.collaborators || []).join(", ")} placeholder="Creator or partner display names" className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                    <span className="mt-1 block text-[11px] text-slate-500">Credits shown with this video; names are not account invitations or verified endorsements.</span>
                  </label>
                  <label className="text-xs text-slate-300 md:col-span-2">Hashtags (maximum 20,000 characters)
                    <textarea name="hashtags" rows={3} maxLength={20000}
                      defaultValue={(video.hashtags || []).join(" ")}
                      placeholder="#technology #education #tutorial"
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                    <span className="mt-1 block text-[11px] text-slate-500">Separate hashtags with spaces, commas or new lines. Existing hashtags are preserved when saved.</span>
                  </label>
                  <label className="text-xs text-slate-300">Category
                    <select
                      name="category"
                      defaultValue={video.category || ""}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-2 text-white"
                    >
                      <option value="">Select a category</option>
                      {[...new Set([...VIDEO_CATEGORIES, ...(video.category ? [video.category] : [])])].map(categoryOption => (
                        <option key={categoryOption} value={categoryOption}>
                          {categoryOption}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      name="customCategory"
                      maxLength={100}
                      placeholder="Or enter a custom category"
                      className="mt-2 w-full rounded-lg border border-white/10 bg-[#090f1d] p-2 text-white"
                    />
                    <span className="mt-1 block text-[11px] text-slate-500">
                      Select from all 42 categories or enter your own. A custom entry takes priority when provided.
                    </span>
                  </label>
                  <label className="text-xs text-slate-300">Language
                    <select name="language" defaultValue={video.language || ""} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white">
                      <option value="">Auto / not specified</option>
                      <option value="en">English</option><option value="ur">Urdu</option><option value="ar">Arabic</option><option value="hi">Hindi</option><option value="pa">Punjabi</option><option value="ps">Pashto</option><option value="sd">Sindhi</option><option value="bn">Bengali</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-300">Visibility
                    <select name="visibility" defaultValue={video.visibility} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white">
                      <option value="PUBLIC">Public</option><option value="UNLISTED">Unlisted</option><option value="PRIVATE">Private</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-300">Schedule or reschedule (optional)
                    <input name="scheduledAt" type="datetime-local"
                      defaultValue={video.scheduledAt
                        ? new Date(new Date(video.scheduledAt).getTime() - new Date(video.scheduledAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
                        : ""}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                    <span className="mt-1 block text-[11px] text-slate-500">Leave empty to clear a pending schedule. Scheduled videos remain private until the release service runs.</span>
                  </label>
                  <VideoPlaylistAssignment videoId={video.id} />
                  <VideoCaptionsEditor videoId={video.id} />
                  <VideoElementsEditor videoId={video.id} />

                  <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-black/20 p-4">
                    <h4 className="mb-3 font-semibold text-cyan-200">Audience and disclosures</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs text-slate-300">Audience
                        <select name="audience" defaultValue={video.audience} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white">
                          <option value="NOT_MADE_FOR_CHILDREN">Not made for children</option>
                          <option value="MADE_FOR_CHILDREN">Made for children</option>
                        </select>
                      </label>
                      <label className="text-xs text-slate-300">Content licence
                        <select name="license" defaultValue={video.license} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white">
                          <option value="STANDARD">Standard licence</option>
                          <option value="CC_BY">Creative Commons — Attribution</option>
                          <option value="CC_BY_SA">Creative Commons — Attribution ShareAlike</option>
                          <option value="CC_BY_NC">Creative Commons — Attribution NonCommercial</option>
                          <option value="CC0">CC0 — Public domain dedication</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {([
                        ["ageRestricted", "Age-restricted content", video.ageRestricted],
                        ["paidPromotion", "Contains paid promotion", video.paidPromotion],
                        ["brandPartnership", "Brand partnership disclosure", video.brandPartnership],
                        ["aiDisclosure", "AI-generated or materially altered content", video.aiDisclosure],
                      ] as const).map(([name, label, checked]) => (
                        <label key={name} className="flex items-start gap-2 text-sm text-slate-200">
                          <input name={name} type="checkbox" defaultChecked={checked} className="mt-1 accent-cyan-300" />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </section>

                  <section className="md:col-span-2 rounded-xl border border-white/10 bg-black/20 p-4">
                    <h4 className="mb-3 font-semibold text-cyan-200">Recording information</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs text-slate-300">Recording date
                        <input name="recordingDate" type="date" defaultValue={video.recordingDate?.slice(0, 10) || ""} className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                      </label>
                      <label className="text-xs text-slate-300">Recording location
                        <input name="recordingLocation" maxLength={160} defaultValue={video.recordingLocation || ""} placeholder="City, region or venue (optional)" className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
                      </label>
                    </div>
                  </section>

                  <section className="md:col-span-2 rounded-xl border border-white/10 bg-black/20 p-4">
                    <h4 className="mb-3 font-semibold text-cyan-200">Video permissions and notifications</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {([
                        ["embeddingAllowed", "Allow embedding on external websites", video.embeddingAllowed],
                        ["notificationsEnabled", "Allow publishing notifications", video.notificationsEnabled],
                        ["remixAllowed", "Allow others to create separate edited versions", video.remixAllowed],
                        ["commentsEnabled", "Allow comments on this video", video.commentsEnabled],
                      ] as const).map(([name, label, checked]) => (
                        <label key={name} className="flex items-start gap-2 text-sm text-slate-200">
                          <input name={name} type="checkbox" defaultChecked={checked} className="mt-1 accent-cyan-300" />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                    <p className="mt-3 text-[11px] text-slate-500">
                      Remix permission is saved here. Separate-version creation and its server-side permission checks are not yet available.
                    </p>
                  </section>

                  <div className="flex flex-wrap items-end gap-2">
                    <button type="submit" className="rounded-lg bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950">Save changes</button>
                    <button type="button" onClick={() => void rollbackPublishing(video.id, video.title)} className="rounded-lg border border-amber-300/30 px-4 py-3 text-sm text-amber-200 hover:bg-amber-500/10">Restore previous publishing settings</button>
                    <button type="button" onClick={() => void deleteVideo(video.id, video.title)} className="rounded-lg border border-red-400/30 px-4 py-3 text-sm text-red-300 hover:bg-red-500/10">Delete video</button>
                  </div>
                  <p className="text-[11px] text-slate-500 md:col-span-2">Storage: {video.storageLabel} · Video ID: {video.id}</p>
                </form>
              </div>;
            })()}
          </> : tab === "Live" ? <StudioLivePanel /> : tab === "Podcasts" ? <StudioPodcastsPanel /> : tab === "Promotions" ? <StudioPromotionsPanel role={role} /> : tab === "Analytics" ? <StudioAnalyticsPanel /> : tab === "Comments" ? <StudioCommentsPanel role={role} /> : tab === "Playlists" ? <StudioPlaylistsPanel /> : tab === "Settings" ? <StudioSettingsPanel /> : tab === "Posts" ? <StudioWorkspacePanel type="POST" /> : tab === "Collaborations" ? <StudioWorkspacePanel type="COLLABORATION" /> : tab === "Ideas" ? <StudioWorkspacePanel type="IDEA" /> : <div className="space-y-3 p-8">
            <h3 className="text-lg font-semibold text-cyan-100">{tab} Workspace</h3>
            <p className="text-sm text-slate-300">This section is now accessible from Studio navigation.</p>
            <p className="text-sm text-slate-400">The current project does not expose a connected database/API for {tab.toLowerCase()} yet. No fake records are displayed, and your existing videos and other creator data are unchanged.</p>
          </div>}
        </section>
      </div>


      <footer className="studio-footer-brand">
        <div className="studio-footer-main">
          <Image
            src="/images/viewers-tube-studio-logo-2.png"
            alt="Viewers Tube official logo"
            width={64}
            height={64}
            className="studio-footer-logo"
          />
          <div>
            <Link href="/" className="studio-footer-title">VIEWERS TUBE</Link>
            <p className="studio-footer-tagline">WATCH · CREATE · SHARE</p>
          </div>
        </div>

        <p className="studio-footer-credit">
          Created &amp; founded by <strong>Adnan Sajjad</strong>
        </p>
        <p className="studio-footer-linktree">
          Linktree:
          <a href="https://linktr.ee/adnansajjad786"
             target="_blank" rel="noopener noreferrer">
            https://linktr.ee/adnansajjad786
          </a>
        </p>
        <p className="studio-footer-bottom">
          © 2026 Viewers Tube. All rights reserved.
        </p>
        <nav className="studio-footer-links" aria-label="Footer navigation">
          <a href="/about">About</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/contact">Contact</a>
          <a href="/creator-guidelines">Creator Guidelines</a>
        </nav>
      </footer>

</main>
  );
}
