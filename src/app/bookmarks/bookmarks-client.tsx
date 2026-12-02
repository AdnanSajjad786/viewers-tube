"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Bookmark = {
  id: string;
  provider: string;
  title: string;
  creator: string;
  description: string | null;
  thumbnailUrl: string | null;
  canonicalUrl: string;
  collectionName: string;
  createdAt: string;
};

const DEFAULT_COLLECTIONS = ["Watch later", "Favorites", "Learning"];

export function BookmarksClient() {
  const [items, setItems] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [collection, setCollection] = useState("All");
  const [newCollection, setNewCollection] = useState("");
  const [customCollections, setCustomCollections] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/bookmarks?limit=200", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load bookmarks.");
      setItems(data.bookmarks || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load bookmarks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const requestedCollection = new URLSearchParams(window.location.search).get("collection");

    void Promise.resolve().then(() => {
      if (requestedCollection) setCollection(requestedCollection);
      void load();
    });
  }, [load]);

  const collections = useMemo(() => [
    "All",
    ...Array.from(new Set([
      ...DEFAULT_COLLECTIONS,
      ...customCollections,
      ...items.map((item) => item.collectionName),
    ])),
  ], [items, customCollections]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCollection = collection === "All" || item.collectionName === collection;
      const matchesQuery = !q ||
        item.title.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q);
      return matchesCollection && matchesQuery;
    });
  }, [items, collection, query]);

  const counts = useMemo(() => ({
    all: items.length,
    watchLater: items.filter((item) => item.collectionName === "Watch later").length,
    favorites: items.filter((item) => item.collectionName === "Favorites").length,
  }), [items]);

  async function remove(id: string) {
    setBusyId(id);
    setError("");
    try {
      const response = await fetch(`/api/bookmarks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to remove bookmark.");
      setItems((previous) => previous.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove bookmark.");
    } finally {
      setBusyId("");
    }
  }

  async function move(id: string, collectionName: string) {
    setBusyId(id);
    setError("");
    try {
      const response = await fetch("/api/bookmarks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, collectionName }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to move bookmark.");
      setItems((previous) => previous.map((item) => item.id === id ? data.bookmark : item));
      setNotice(`Moved to ${collectionName}.`);
      window.setTimeout(() => setNotice(""), 2600);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to move bookmark.");
    } finally {
      setBusyId("");
    }
  }

  function addCollection() {
    const name = newCollection.trim().slice(0, 60);
    if (!name) return;
    if (!collections.includes(name)) setCustomCollections((current) => [...current, name]);
    setCollection("All");
    setNewCollection("");
    setNotice(`“${name}” is ready. Choose it on a saved video to assign that video to the collection.`);
    window.setTimeout(() => setNotice(""), 4200);
  }

  return (
    <main className="vt-bookmarks-page min-h-screen px-4 pb-16 pt-20 text-white sm:px-7 lg:px-9 lg:pt-10">
      <div className="vt-bookmarks-wrap mx-auto max-w-[1420px]">
        <div className="vt-bookmarks-topline">
          <div>
            <p className="vt-bookmarks-kicker"><span className="vt-status-pulse" /> PERSONAL LIBRARY / VIEWERS TUBE</p>
            <h1 className="vt-bookmarks-title">Your saved <span>universe.</span></h1>
            <p className="vt-bookmarks-subtitle">Keep the videos worth coming back to, all in one private library.</p>
          </div>
          <Link href="/" className="vt-bookmarks-explore">Explore videos <span>↗</span></Link>
        </div>

        <div className="vt-bookmarks-summary">
          <div className="vt-bookmarks-stat"><span>ALL SAVED</span><strong>{counts.all}</strong><small>Videos in your library</small></div>
          <div className="vt-bookmarks-stat"><span>WATCH LATER</span><strong>{counts.watchLater}</strong><small>Queue for another time</small></div>
          <div className="vt-bookmarks-stat"><span>FAVOURITES</span><strong>{counts.favorites}</strong><small>Your standout picks</small></div>
        </div>

        <section className="vt-bookmarks-workspace" aria-label="Manage saved videos">
          <div className="vt-bookmarks-toolbar">
            <div className="vt-bookmarks-search">
              <span aria-hidden="true">⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Search titles, creators or descriptions…" aria-label="Search bookmarks" />
              {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search">×</button>}
            </div>
            <form className="vt-collection-create" onSubmit={(event) => { event.preventDefault(); addCollection(); }}>
              <input value={newCollection} onChange={(event) => setNewCollection(event.target.value)}
                placeholder="Name a collection" aria-label="New collection name" maxLength={60} />
              <button type="submit" disabled={!newCollection.trim()}>+ Create</button>
            </form>
          </div>

          <div className="vt-bookmarks-filterbar">
            <div className="vt-bookmarks-collections" aria-label="Filter by collection">
              {collections.map((name) => {
                const count = name === "All" ? items.length : items.filter((item) => item.collectionName === name).length;
                return (
                  <button key={name} type="button" onClick={() => setCollection(name)}
                    aria-pressed={collection === name}
                    className={collection === name ? "is-active" : ""}>
                    {name}<span>{count}</span>
                  </button>
                );
              })}
            </div>
            <span className="vt-bookmarks-result-count">{visible.length} {visible.length === 1 ? "item" : "items"}</span>
          </div>

          {notice && <p className="vt-bookmarks-notice" role="status">{notice}</p>}
          {error && (
            <div role="alert" className="vt-bookmarks-error">
              <span>{error}</span><button type="button" onClick={() => void load()}>Try again</button>
            </div>
          )}

          {loading ? (
            <div className="vt-bookmarks-empty"><span className="vt-loading-orbit" /><h2>Opening your library</h2><p>Loading your saved videos…</p></div>
          ) : visible.length === 0 ? (
            <div className="vt-bookmarks-empty">
              <div className="vt-bookmarks-empty-icon">☆</div>
              <p className="vt-bookmarks-kicker">YOUR NEXT GREAT WATCH</p>
              <h2>{items.length === 0 ? "Your library starts here." : "No videos match this view."}</h2>
              <p>{items.length === 0
                ? "Save a video while exploring Viewers Tube and it will be waiting here."
                : "Try another collection or clear your search to see more saved videos."}</p>
              <div className="vt-bookmarks-empty-actions">
                {items.length > 0 && <button type="button" onClick={() => { setCollection("All"); setQuery(""); }}>Clear filters</button>}
                <Link href="/">Discover videos ↗</Link>
              </div>
            </div>
          ) : (
            <div className="vt-bookmarks-grid">
              {visible.map((item) => (
                <article key={item.id} className="vt-bookmark-card">
                  <a href={item.canonicalUrl} target="_blank" rel="noopener noreferrer" className="vt-bookmark-art" aria-label={`Open ${item.title}`}>
                    {item.thumbnailUrl
                      ? <img src={item.thumbnailUrl} alt="" loading="lazy" />
                      : <span className="vt-bookmark-placeholder">▶</span>}
                    <span className="vt-bookmark-play">▶</span>
                    <span className="vt-bookmark-provider">{item.provider.replaceAll("_", " ")}</span>
                  </a>
                  <div className="vt-bookmark-body">
                    <div className="vt-bookmark-meta"><span>{item.creator || "Unknown creator"}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString()}</time></div>
                    <a href={item.canonicalUrl} target="_blank" rel="noopener noreferrer" className="vt-bookmark-title">{item.title}</a>
                    {item.description && <p className="vt-bookmark-description">{item.description}</p>}
                    <div className="vt-bookmark-actions">
                      <label className="vt-bookmark-move">
                        <span className="sr-only">Move {item.title} to collection</span>
                        <select value={item.collectionName} disabled={busyId === item.id}
                          onChange={(event) => void move(item.id, event.target.value)}>
                          {collections.filter((name) => name !== "All").map((name) => <option key={name} value={name}>{name}</option>)}
                          {!collections.includes(item.collectionName) && <option value={item.collectionName}>{item.collectionName}</option>}
                        </select>
                      </label>
                      <button type="button" className="vt-bookmark-remove" onClick={() => void remove(item.id)} disabled={busyId === item.id}>
                        {busyId === item.id ? "Working…" : "Remove"}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <p className="vt-bookmarks-privacy">Your bookmarks are private to your account. <Link href="/privacy">Privacy details</Link></p>
      </div>
    </main>
  );
}
