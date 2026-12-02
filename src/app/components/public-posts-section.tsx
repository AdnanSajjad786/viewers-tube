"use client";

import { useEffect, useState, type ReactNode } from "react";

type PublicPost = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  publishedAt: string;
  creator: string;
  channelSlug: string | null;
};

function linkifyText(text: string): ReactNode[] {
  const pattern = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  const output: ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const original = match[0];
    let urlText = original;

    while (/[.,!?;:)\]}]$/.test(urlText)) {
      urlText = urlText.slice(0, -1);
    }

    if (!urlText) continue;

    if (start > cursor) {
      output.push(text.slice(cursor, start));
    }

    const href = urlText.toLowerCase().startsWith("www.")
      ? `https://${urlText}`
      : urlText;

    try {
      const parsed = new URL(href);

      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        output.push(
          <a
            key={`link-${index++}`}
            href={parsed.href}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-medium text-cyan-300 underline decoration-cyan-300/40 underline-offset-4 hover:text-cyan-200"
          >
            {urlText}
          </a>
        );
      } else {
        output.push(urlText);
      }
    } catch {
      output.push(urlText);
    }

    if (urlText.length < original.length) {
      output.push(original.slice(urlText.length));
    }

    cursor = start + original.length;
  }

  if (cursor < text.length) {
    output.push(text.slice(cursor));
  }

  return output;
}

export default function PublicPostsSection() {
  const [items, setItems] = useState<PublicPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set()
  );

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/posts", {
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Could not load posts.");
        }

        setItems(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError") {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  function toggleExpanded(id: string) {
    setExpandedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (!loading && !error && items.length === 0) return null;

  const visiblePosts = items.slice(0, 3);

  return (
    <section
      className="w-full min-w-0 px-[5%] py-10 sm:py-12"
      aria-label="Creator community posts"
    >
      <div className="w-full min-w-0">
        <div className="mb-5">
          <p className="text-xs font-bold tracking-[0.2em] text-cyan-400">
            FROM OUR CREATORS
          </p>
          <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
            Community posts
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            The latest updates and stories from Viewers Tube creators.
          </p>
        </div>

        {loading ? (
          <p className="py-6 text-center text-sm text-slate-400">
            Loading community posts…
          </p>
        ) : error ? (
          <p role="status" className="py-5 text-sm text-slate-400">
            Community posts are temporarily unavailable.
          </p>
        ) : (
          <div className="flex w-full min-w-0 flex-col gap-4">
            {visiblePosts.map(post => {
              const expanded = expandedIds.has(post.id);
              const hasLongBody = post.body.length > 180;

              return (
                <article
                  key={post.id}
                  className="w-full min-w-0 rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:p-6"
                >
                  <h3 className="break-words text-base font-semibold text-white sm:text-lg">
                    {post.title}
                  </h3>

                  <p className="mt-2 text-xs text-cyan-300">
                    {post.creator}
                  </p>

                  {post.body && (
                    <p
                      className={`mt-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-6 text-slate-300 ${
                        expanded ? "" : "line-clamp-3"
                      }`}
                    >
                      {linkifyText(post.body)}
                    </p>
                  )}

                  {hasLongBody && (
                    <button
                      type="button"
                      onClick={() => toggleExpanded(post.id)}
                      aria-expanded={expanded}
                      className="mt-3 text-sm font-semibold text-cyan-300 hover:text-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                    >
                      {expanded ? "Read less ↑" : "Read more ↓"}
                    </button>
                  )}

                  {post.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {post.tags.slice(0, 4).map(tag => (
                        <span
                          key={tag}
                          className="max-w-full break-all rounded-full bg-white/[0.07] px-2.5 py-1 text-xs text-slate-300"
                        >
                          #{tag}
                        </span>
                      ))}
                      {post.tags.length > 4 && (
                        <span className="text-xs text-slate-500">
                          +{post.tags.length - 4} more
                        </span>
                      )}
                    </div>
                  )}

                  <p className="mt-4 border-t border-white/10 pt-3 text-[11px] text-slate-500">
                    {new Date(post.publishedAt).toLocaleDateString()}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
