"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type WorkspaceType = "POST" | "COLLABORATION" | "IDEA";
type Item = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  status: string;
  visibility: string;
  partnerName: string | null;
  partnerEmail: string | null;
  createdAt: string;
  updatedAt: string;
};

const statusOptions: Record<WorkspaceType, string[]> = {
  POST: ["DRAFT", "PUBLISHED", "ARCHIVED"],
  COLLABORATION: ["DRAFT", "REQUESTED", "ACCEPTED", "DECLINED", "COMPLETED"],
  IDEA: ["IDEA", "IN_PROGRESS", "USED", "ARCHIVED"],
};
const initialStatus: Record<WorkspaceType, string> = {
  POST: "DRAFT",
  COLLABORATION: "DRAFT",
  IDEA: "IDEA",
};

export function StudioWorkspacePanel({ type }: { type: WorkspaceType }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [status, setStatus] = useState(initialStatus[type]);
  const [visibility, setVisibility] = useState("PRIVATE");
  const [partnerName, setPartnerName] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");

  const endpoint = `/api/studio/workspace/${type}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load workspace.");
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workspace.");
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- Initial workspace data fetch.
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter(item =>
      [item.title, item.body, item.status, item.partnerName, item.partnerEmail, ...item.tags]
        .some(value => value?.toLowerCase().includes(term))
    );
  }, [items, search]);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setBody("");
    setTagsText("");
    setStatus(initialStatus[type]);
    setVisibility("PRIVATE");
    setPartnerName("");
    setPartnerEmail("");
  }

  function startEdit(item: Item) {
    setEditingId(item.id);
    setTitle(item.title);
    setBody(item.body);
    setTagsText(item.tags.join(", "));
    setStatus(item.status);
    setVisibility(item.visibility || "PRIVATE");
    setPartnerName(item.partnerName || "");
    setPartnerEmail(item.partnerEmail || "");
    setNotice("");
    setError("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      title,
      body,
      tags: tagsText.split(",").map(tag => tag.trim()).filter(Boolean),
      status,
      ...(type === "POST" ? { visibility } : {}),
      ...(type === "COLLABORATION" ? { partnerName, partnerEmail } : {}),
    };
    try {
      const response = await fetch(
        editingId ? `${endpoint}/${encodeURIComponent(editingId)}` : endpoint,
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save item.");
      resetForm();
      setNotice(editingId ? "Changes saved." : "Item created.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save item.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: Item) {
    if (!window.confirm(`Permanently delete "${item.title}"?`)) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete item.");
      if (editingId === item.id) resetForm();
      setNotice("Item deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete item.");
    }
  }

  const heading = type === "POST" ? "Posts workspace"
    : type === "COLLABORATION" ? "Collaborations workspace" : "Ideas workspace";

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-cyan-100">{heading}</h3>
          <p className="mt-1 text-xs text-slate-400">
            {type === "POST" ? "Create and manage your post drafts and Studio publishing status."
              : type === "COLLABORATION" ? "Track collaboration partners, requests and outcomes."
              : "Capture, organise and track ideas for future content."}
          </p>
        </div>
        <span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">
          {items.length} items
        </span>
      </div>

      {type === "POST" && (
        <p className="rounded-lg border border-cyan-300/20 bg-cyan-300/[0.05] p-3 text-xs text-cyan-100">
          Public posts appear on the Viewers Tube homepage. Only posts marked PUBLISHED and PUBLIC are distributed.
        </p>
      )}

      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}

      <form onSubmit={save} className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4 md:grid-cols-2">
        <h4 className="font-semibold text-white md:col-span-2">{editingId ? "Edit item" : `Create ${type.toLowerCase()}`}</h4>
        <label className="text-xs text-slate-300 md:col-span-2">
          Title
          <input required maxLength={180} value={title} onChange={event => setTitle(event.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white"
            placeholder="Enter a clear title" />
        </label>
        <label className="text-xs text-slate-300 md:col-span-2">
          Description / notes
          <textarea maxLength={20000} rows={4} value={body} onChange={event => setBody(event.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white"
            placeholder="Add details, outline, brief or notes..." />
          <span className="mt-1 block text-right text-slate-500">{body.length.toLocaleString()} / 20,000</span>
        </label>
        <label className="text-xs text-slate-300">
          Tags (comma-separated)
          <input value={tagsText} onChange={event => setTagsText(event.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white"
            placeholder="education, tutorial, travel" />
        </label>
        <label className="text-xs text-slate-300">
          Status
          <select value={status} onChange={event => setStatus(event.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white">
            {statusOptions[type].map(option => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}
          </select>
        </label>

        {type === "POST" && (
          <label className="text-xs text-slate-300">
            Audience visibility
            <select value={visibility} onChange={event => setVisibility(event.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white">
              <option value="PRIVATE">Private — only me</option>
              <option value="PUBLIC">Public — show on homepage</option>
            </select>
          </label>
        )}

        {type === "COLLABORATION" && <>
          <label className="text-xs text-slate-300">
            Partner name
            <input maxLength={120} value={partnerName} onChange={event => setPartnerName(event.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
          </label>
          <label className="text-xs text-slate-300">
            Partner email
            <input type="email" maxLength={254} value={partnerEmail} onChange={event => setPartnerEmail(event.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white" />
          </label>
        </>}

        <div className="flex flex-wrap gap-2 md:col-span-2">
          <button disabled={saving} type="submit"
            className="rounded-lg bg-cyan-300 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
            {saving ? "Saving..." : editingId ? "Save changes" : "Create item"}
          </button>
          {editingId && <button type="button" onClick={resetForm}
            className="rounded-lg border border-white/15 px-4 py-3 text-sm text-slate-200">Cancel edit</button>}
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-3">
        <input value={search} onChange={event => setSearch(event.target.value)}
          placeholder={`Search ${type.toLowerCase()}...`}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#101727] px-3 py-2.5 text-sm text-white" />
        <button type="button" onClick={() => void load()}
          className="rounded-lg border border-white/15 px-4 py-2.5 text-sm text-slate-200">Refresh</button>
      </div>

      {loading ? <p className="py-8 text-center text-sm text-slate-400">Loading workspace...</p>
        : filtered.length === 0 ? <p className="rounded-xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-400">
          No items yet. Create your first one above.
        </p>
        : <div className="grid gap-3">
          {filtered.map(item => (
            <article key={item.id} className="rounded-xl border border-white/10 bg-[#101727]/80 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="break-words font-semibold text-white">{item.title}</h4>
                  <p className="mt-1 text-xs text-cyan-200">{item.status.replaceAll("_", " ")}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => startEdit(item)}
                    className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200">Edit</button>
                  <button type="button" onClick={() => void remove(item)}
                    className="rounded-lg border border-red-400/25 px-3 py-2 text-xs text-red-300">Delete</button>
                </div>
              </div>
              {item.body && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-300">{item.body}</p>}
              {type === "COLLABORATION" && (item.partnerName || item.partnerEmail) &&
                <p className="mt-2 text-xs text-slate-400">Partner: {item.partnerName || "—"} {item.partnerEmail ? `(${item.partnerEmail})` : ""}</p>}
              {item.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
                {item.tags.map(tag => <span key={tag} className="rounded-full bg-white/[0.06] px-2 py-1 text-[11px] text-slate-300">#{tag}</span>)}
              </div>}
              <p className="mt-3 text-[11px] text-slate-500">Updated {new Date(item.updatedAt).toLocaleString()}</p>
            </article>
          ))}
        </div>}
    </div>
  );
}
