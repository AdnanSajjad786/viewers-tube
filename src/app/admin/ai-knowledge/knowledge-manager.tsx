"use client";

import { useCallback, useEffect, useState } from "react";

type Entry = {
  id: string; title: string; content: string; visibility: string;
  status: string; version: number; updatedAt: string; versionCount: number;
};
type Version = {
  id: string; entryId: string; title: string; content: string;
  visibility: string; status: string; version: number; createdAt: string;
};

export default function KnowledgeManager() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [visibility, setVisibility] = useState("PUBLIC");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/admin/ai-knowledge", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load knowledge.");
    setEntries(data.entries || []);
    setVersions(data.versions || []);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadEntries() {
      try {
        const response = await fetch("/api/admin/ai-knowledge", {
          cache: "no-store",
        });
        const data = await response.json() as {
          entries?: Entry[];
          versions?: Version[];
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || "Unable to load knowledge.");
        }
        if (!cancelled) {
          setEntries(data.entries || []);
          setVersions(data.versions || []);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "Unable to load knowledge.");
        }
      }
    }

    void loadEntries();
    return () => { cancelled = true; };
  }, []);

  function choose(entry: Entry) {
    setSelected(entry);
    setTitle(entry.title);
    setContent(entry.content);
    setVisibility(entry.visibility);
    setMessage("");
  }

  async function action(payload: Record<string, string>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/ai-knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Operation failed.");
      setMessage(data.status ? `Saved successfully. Status: ${data.status}` : "Saved successfully.");
      await refresh();
      if (payload.action === "create") {
        const found = (await fetch("/api/admin/ai-knowledge", { cache: "no-store" }).then(r => r.json())).entries as Entry[];
        const created = found.find(item => item.id === data.id);
        if (created) choose(created);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Operation failed.");
    } finally {
      setBusy(false);
    }
  }

  const relatedVersions = selected ? versions.filter(v => v.entryId === selected.id) : [];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header>
        <p className="text-sm font-semibold text-blue-600">ADMINISTRATION</p>
        <h1 className="text-3xl font-bold">AI Knowledge Manager</h1>
        <p className="mt-2 text-sm text-gray-500">
          Draft, review, approve and version the assistant&apos;s permanent knowledge.
          Only approved PUBLIC entries are synchronized into public assistant responses.
        </p>
      </header>

      {message && <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Knowledge entries</h2>
            <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => {
              setSelected(null); setTitle(""); setContent(""); setVisibility("PUBLIC");
            }}>New entry</button>
          </div>
          {entries.map(entry => (
            <button key={entry.id} onClick={() => choose(entry)}
              className={`block w-full rounded-xl border p-3 text-left ${selected?.id === entry.id ? "border-blue-500 bg-blue-50/50" : ""}`}>
              <span className="block font-medium">{entry.title}</span>
              <span className="mt-1 block text-xs text-gray-500">
                {entry.status} · {entry.visibility} · v{entry.version}
              </span>
            </button>
          ))}
          {!entries.length && <p className="text-sm text-gray-500">No entries yet.</p>}
        </section>

        <section className="space-y-4 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">{selected ? "Edit knowledge" : "Create knowledge"}</h2>
          <label className="block text-sm font-medium">Title
            <input value={title} onChange={e => setTitle(e.target.value)}
              maxLength={160} className="mt-1 w-full rounded-lg border p-3" />
          </label>
          <label className="block text-sm font-medium">Knowledge content
            <textarea value={content} onChange={e => setContent(e.target.value)}
              maxLength={20000} rows={12} className="mt-1 w-full rounded-lg border p-3" />
          </label>
          <label className="block text-sm font-medium">Visibility
            <select value={visibility} onChange={e => setVisibility(e.target.value)}
              className="mt-1 block w-full rounded-lg border p-3">
              <option value="PUBLIC">Public — eligible after approval</option>
              <option value="PRIVATE">Private — never sent to public assistant</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !title.trim() || !content.trim()}
              onClick={() => action({ action: selected ? "save" : "create", ...(selected ? { id: selected.id } : {}), title, content, visibility })}
              className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50">
              {busy ? "Saving…" : selected ? "Save draft" : "Create draft"}
            </button>
            {selected && selected.status !== "APPROVED" && (
              <button disabled={busy || !title.trim() || !content.trim()}
                onClick={async () => {
                  await action({ action: "save", id: selected.id, title, content, visibility });
                  await action({ action: "approve", id: selected.id });
                }}
                className="rounded-lg border px-4 py-2">Save and approve</button>
            )}
            {selected && selected.status === "APPROVED" && (
              <button disabled={busy} onClick={() => action({ action: "archive", id: selected.id })}
                className="rounded-lg border px-4 py-2">Archive</button>
            )}
          </div>

          {selected && (
            <div className="border-t pt-4">
              <h3 className="mb-2 font-semibold">Version history</h3>
              {relatedVersions.map(version => (
                <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
                  <span>Version {version.version} · {version.status} · {new Date(version.createdAt).toLocaleString()}</span>
                  <button disabled={busy} className="rounded border px-2 py-1"
                    onClick={() => {
                      if (confirm("Restore this version as a new draft? It will require approval again.")) {
                        action({ action: "rollback", id: selected.id, versionId: version.id });
                      }
                    }}>Restore as draft</button>
                </div>
              ))}
              {!relatedVersions.length && <p className="text-sm text-gray-500">No versions recorded.</p>}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
