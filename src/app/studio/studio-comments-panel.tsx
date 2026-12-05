"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type CommentAuthor = {
  id: string;
  displayName: string;
  image: string | null;
};

type CommentReply = {
  id: string;
  content: string;
  createdAt: string;
  user: CommentAuthor;
};

type CommentThread = {
  id: string;
  content: string;
  createdAt: string;
  user: CommentAuthor;
  video: {
    id: string;
    title: string;
    channel: { name: string };
  };
  replies: CommentReply[];
};

type CommentsResponse = {
  scope: "platform" | "creator";
  comments: CommentThread[];
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unknown date"
    : date.toLocaleString();
}

async function fetchComments(): Promise<CommentsResponse> {
  const response = await fetch("/api/studio/comments", {
    cache: "no-store",
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Could not load comments.");
  }

  return data as CommentsResponse;
}

export function StudioCommentsPanel({ role }: { role: string }) {
  const [comments, setComments] = useState<CommentThread[]>([]);
  const [scope, setScope] = useState<"platform" | "creator">("creator");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadComments = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await fetchComments();
      setComments(Array.isArray(result.comments) ? result.comments : []);
      setScope(result.scope === "platform" ? "platform" : "creator");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load comments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchComments()
      .then((result) => {
        if (!active) return;
        setComments(Array.isArray(result.comments) ? result.comments : []);
        setScope(result.scope === "platform" ? "platform" : "creator");
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load comments.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredComments = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return comments;

    return comments.filter((comment) => {
      const searchable = [
        comment.content,
        comment.user.displayName,
        comment.video.title,
        comment.video.channel.name,
        ...comment.replies.flatMap((reply) => [
          reply.content,
          reply.user.displayName,
        ]),
      ];

      return searchable.some((value) => value.toLowerCase().includes(term));
    });
  }, [comments, search]);

  const replyCount = comments.reduce(
    (total, comment) => total + comment.replies.length,
    0,
  );

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-cyan-100">Comments Workspace</h2>
          <p className="mt-1 text-sm text-slate-400">
            {scope === "platform"
              ? "Platform-wide comment overview"
              : "Comments on videos owned by your channel"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadComments()}
          disabled={loading}
          className="rounded-lg border border-cyan-300/30 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-300/10 disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh comments"}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-400">Comment threads loaded</p>
          <p className="mt-1 text-2xl font-bold text-white">{comments.length}</p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-400">Replies loaded</p>
          <p className="mt-1 text-2xl font-bold text-white">{replyCount}</p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-400">Access scope</p>
          <p className="mt-1 text-lg font-bold text-cyan-100">
            {scope === "platform" ? "Platform" : "Your channel"}
          </p>
        </div>
      </div>

      <div>
        <label htmlFor="studio-comment-search" className="mb-2 block text-sm text-slate-300">
          Search comments, authors, videos, channels, and replies
        </label>
        <input
          id="studio-comment-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Type to filter comments…"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300"
        />
      </div>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-950/20 p-4 text-sm text-red-200">
          {error}
        </div>
      ) : loading ? (
        <p className="py-8 text-center text-sm text-slate-400">
          Loading comments…
        </p>
      ) : filteredComments.length === 0 ? (
        <div className="rounded-xl border border-slate-700 bg-slate-900/40 p-8 text-center">
          <h3 className="font-semibold text-slate-200">
            {comments.length === 0 ? "No comments found yet" : "No matching comments"}
          </h3>
          <p className="mt-2 text-sm text-slate-400">
            {comments.length === 0
              ? "Comments on eligible videos will appear here."
              : "Try a different search term."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredComments.map((comment) => (
            <article
              key={comment.id}
              className="rounded-xl border border-slate-700 bg-slate-900/50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-100">
                    {comment.user.displayName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(comment.createdAt)}
                  </p>
                </div>
                <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-cyan-100">
                  {comment.video.channel.name}
                </span>
              </div>

              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">
                {comment.content}
              </p>

              <p className="mt-3 text-xs text-slate-400">
                Video: <span className="text-cyan-100">{comment.video.title}</span>
              </p>

              {comment.replies.length > 0 && (
                <div className="mt-4 space-y-3 border-l-2 border-slate-700 pl-4">
                  {comment.replies.map((reply) => (
                    <div key={reply.id}>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-sm font-semibold text-slate-300">
                          {reply.user.displayName}
                        </span>
                        <span className="text-xs text-slate-500">
                          {formatDate(reply.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-300">
                        {reply.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Showing up to 100 recent comment threads and up to 30 replies per thread.
        This workspace is read-only; it does not hide or delete comments.
        {role === "ADMIN" ? " Admin access is platform-wide." : ""}
      </p>
    </div>
  );
}
