"use client";

import { useCallback, useEffect, useState } from "react";

type CommentItem = {
  id: string;
  content: string;
  createdAt: string;
  user: { id: string; displayName: string; image: string | null };
  replies?: CommentItem[];
};

type PlaylistItem = { id: string; title: string; _count?: { items: number } };

type Props = {
  videoId: string;
  title: string;
  creator: string;
  description?: string | null;
  commentsEnabled: boolean;
};

function renderDescriptionWithLinks(value: string) {
  const pattern = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
  const output: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(value)) !== null) {
    const rawUrl = match[0];
    let url = rawUrl;
    let trailing = "";

    while (/[),.!?;:]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }

    if (match.index > lastIndex) {
      output.push(value.slice(lastIndex, match.index));
    }

    const href = url.toLowerCase().startsWith("www.")
      ? `https://${url}`
      : url;

    let safeUrl = false;
    try {
      const parsed = new URL(href);
      safeUrl = parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      safeUrl = false;
    }

    if (safeUrl) {
      output.push(
        <a key={key++} href={href} target="_blank" rel="noopener noreferrer"
          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200">
          {url}
        </a>
      );
    } else {
      output.push(url);
    }

    if (trailing) output.push(trailing);
    lastIndex = match.index + rawUrl.length;
  }

  if (lastIndex < value.length) {
    output.push(value.slice(lastIndex));
  }

  return output;
}

export function WatchInteractions({
  videoId, title, creator, description, commentsEnabled,
}: Props) {
  const [reaction, setReaction] = useState<string | null>(null);
  const [likes, setLikes] = useState(0);
  const [dislikes, setDislikes] = useState(0);
  const [subscribed, setSubscribed] = useState(false);
  const [subscribers, setSubscribers] = useState(0);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState("");
  const [newPlaylist, setNewPlaylist] = useState("");
  const [reportReason, setReportReason] = useState("SPAM");
  const [reportDetails, setReportDetails] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const fetchJson = async (url: string): Promise<any | null> => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) return null;
        return await response.json();
      } catch {
        return null;
      }
    };

    const [r, c, s, p] = await Promise.all([
      fetchJson(`/api/videos/${encodeURIComponent(videoId)}/reaction`),
      fetchJson(`/api/videos/${encodeURIComponent(videoId)}/comments`),
      fetchJson(`/api/videos/${encodeURIComponent(videoId)}/subscription`),
      fetchJson("/api/playlists"),
    ]);

    if (r) {
      setReaction(r.reaction ?? null);
      setLikes(r.likes ?? 0);
      setDislikes(r.dislikes ?? 0);
    }
    if (c) setComments(Array.isArray(c.comments) ? c.comments : []);
    if (s) {
      setSubscribed(Boolean(s.subscribed));
      setSubscribers(s.subscribers ?? 0);
    }
    if (p) setPlaylists(Array.isArray(p.playlists) ? p.playlists : []);
  }, [videoId]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void refresh();
    });
    return () => { active = false; };
  }, [refresh]);

  async function react(value: "LIKE" | "DISLIKE") {
    setBusy(true);
    setMessage("");
    try {
      const response = reaction === value
        ? await fetch(`/api/videos/${encodeURIComponent(videoId)}/reaction`, { method: "DELETE" })
        : await fetch(`/api/videos/${encodeURIComponent(videoId)}/reaction`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reaction: value }),
          });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Reaction failed.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleSubscription() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/videos/${encodeURIComponent(videoId)}/subscription`, {
        method: subscribed ? "DELETE" : "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Subscription failed.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function postComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commentText.trim()) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/videos/${encodeURIComponent(videoId)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText, parentId: replyTo }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Comment failed.");
      setCommentText("");
      setReplyTo(null);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function createPlaylist(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newPlaylist.trim()) return;
    setBusy(true);
    try {
      const response = await fetch("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newPlaylist }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Playlist creation failed.");
      setNewPlaylist("");
      await refresh();
      if (data.playlist?.id) setSelectedPlaylist(data.playlist.id);
      setMessage("Playlist created.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function addToPlaylist() {
    if (!selectedPlaylist) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/playlists/${encodeURIComponent(selectedPlaylist)}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not add video.");
      setMessage("Video added to playlist.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function saveForLater() {
    setBusy(true);
    try {
      const response = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "VIEWERS_TUBE",
          sourceKey: `viewers_tube:${videoId}`,
          videoId,
          title,
          creator,
          canonicalUrl: `/watch?provider=viewers_tube&id=${encodeURIComponent(videoId)}`,
          collectionName: "Watch later",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save video.");
      setMessage("Saved to Watch later.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch(`/api/videos/${encodeURIComponent(videoId)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reportReason, details: reportDetails }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Report submission failed.");
      setReportDetails("");
      setMessage("Report submitted for review.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please sign in and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="watch-interactions" aria-label="Video actions">
      <div className="watch-action-row">
        <button type="button" disabled={busy} aria-pressed={reaction === "LIKE"} onClick={() => void react("LIKE")}>
          👍 Like {likes}
        </button>
        <button type="button" disabled={busy} aria-pressed={reaction === "DISLIKE"} onClick={() => void react("DISLIKE")}>
          👎 Dislike {dislikes}
        </button>
        <button type="button" disabled={busy} onClick={() => void saveForLater()}>＋ Watch later</button>
        <button type="button" disabled={busy} onClick={() => void toggleSubscription()}>
          {subscribed ? "Subscribed" : "Subscribe"} · {subscribers}
        </button>
      </div>

      <details className="watch-playlist-panel">
        <summary>Add to playlist</summary>
        <div>
          <select value={selectedPlaylist} onChange={(event) => setSelectedPlaylist(event.target.value)}>
            <option value="">Choose your playlist</option>
            {playlists.map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.title}</option>)}
          </select>
          <button type="button" disabled={busy || !selectedPlaylist} onClick={() => void addToPlaylist()}>Add video</button>
          <form onSubmit={createPlaylist}>
            <input value={newPlaylist} onChange={(event) => setNewPlaylist(event.target.value)} maxLength={100} placeholder="New playlist name" />
            <button type="submit" disabled={busy || !newPlaylist.trim()}>Create playlist</button>
          </form>
        </div>
      </details>

      {description && (
        <details className="watch-description" open>
          <summary>Video description</summary>
          <p>{renderDescriptionWithLinks(description)}</p>
        </details>
      )}

      {commentsEnabled ? (
        <section className="watch-comments">
          <h2>Comments ({comments.length})</h2>
          <form onSubmit={postComment}>
            {replyTo && <p>Replying to a comment <button type="button" onClick={() => setReplyTo(null)}>Cancel reply</button></p>}
            <textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} maxLength={3000} rows={3} placeholder="Add a comment..." />
            <button type="submit" disabled={busy || !commentText.trim()}>Post comment</button>
          </form>
          {comments.map((comment) => (
            <article key={comment.id} className="watch-comment">
              <strong>{comment.user.displayName || "Viewer"}</strong>
              <p>{comment.content}</p>
              <button type="button" onClick={() => setReplyTo(comment.id)}>Reply</button>
              {comment.replies?.map((reply) => (
                <div key={reply.id} className="watch-comment-reply">
                  <strong>{reply.user.displayName || "Viewer"}</strong>
                  <p>{reply.content}</p>
                  <button type="button" onClick={() => setReplyTo(reply.id)}>Reply</button>
                </div>
              ))}
            </article>
          ))}
          {comments.length === 0 && <p>No comments yet. Start the conversation.</p>}
        </section>
      ) : (
        <p>Comments are disabled for this video.</p>
      )}

      <details className="watch-report-panel">
        <summary>Report video</summary>
        <form onSubmit={submitReport}>
          <select value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
            <option value="SPAM">Spam</option>
            <option value="HARASSMENT">Harassment</option>
            <option value="HATE_OR_ABUSE">Hate or abuse</option>
            <option value="VIOLENCE">Violence</option>
            <option value="SEXUAL_CONTENT">Sexual content</option>
            <option value="COPYRIGHT">Copyright</option>
            <option value="MISINFORMATION">Misinformation</option>
            <option value="OTHER">Other</option>
          </select>
          <textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={1000} rows={2} placeholder="Additional details (optional)" />
          <button type="submit" disabled={busy}>Submit report</button>
        </form>
      </details>

      {message && <p role="status" aria-live="polite">{message}</p>}
      <style jsx>{`
        .watch-interactions { display:grid; gap:10px; margin:12px 0 22px; min-width:0; }
        .watch-action-row {
          display:flex; align-items:center; flex-wrap:wrap; gap:7px;
          padding:9px; border:1px solid rgba(160,175,195,.24);
          border-radius:13px; background:rgba(255,255,255,.045);
        }
        .watch-interactions button, .watch-interactions select, .watch-interactions input, .watch-interactions textarea {
          border:1px solid #52647a; border-radius:9px; padding:8px 11px;
          background:#172438; color:#f4f7fb; font:inherit; font-size:13px;
          max-width:100%;
        }
        .watch-action-row button { flex:0 0 auto; white-space:nowrap; border-radius:999px; padding:8px 12px; }
        .watch-interactions button { cursor:pointer; transition:background .18s ease,border-color .18s ease; }
        .watch-interactions button:hover:not(:disabled) { background:#263d5a; border-color:#8ca6c5; }
        .watch-interactions button[aria-pressed="true"] { background:#155e75; border-color:#67d5e6; }
        .watch-interactions button:disabled { opacity:.55; cursor:not-allowed; }
        .watch-interactions form { display:grid; gap:8px; margin-top:10px; }
        .watch-interactions textarea { width:100%; resize:vertical; }
        .watch-interactions details { border:1px solid rgba(160,175,195,.28); border-radius:11px; padding:10px 12px; background:rgba(255,255,255,.035); min-width:0; }
        .watch-interactions summary { cursor:pointer; font-weight:600; font-size:13px; }
        .watch-comments h2 { font-size:18px; margin:4px 0 12px; }
        .watch-comment { border-bottom:1px solid rgba(160,175,195,.2); padding:12px 0; }
        .watch-comment p, .watch-description p { white-space:pre-wrap; overflow-wrap:anywhere; }
        .watch-comment-reply { margin:10px 0 0 20px; padding-left:12px; border-left:2px solid var(--border, #777); }
        @media (max-width: 560px) {
          .watch-action-row { gap:6px; padding:7px; }
          .watch-action-row button { padding:7px 10px; font-size:12px; }
        }
      `}</style>
    </section>
  );
}
