"use client";

import { useCallback, useEffect, useState } from "react";

type FileEntry = { code: string; path: string };
type GitStatus = {
  branch: string; remote: string; connected: boolean; files: FileEntry[];
  staged: number; unstaged: number; untracked: number; stagedFiles: string[];
  lastCommit: { hash: string; date: string; message: string }; checkedAt: string;
};

export default function GitManagerPanel() {
  const [data, setData] = useState<GitStatus | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [commitMessage, setCommitMessage] = useState("");
  const [diff, setDiff] = useState<{path:string;diff:string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/engineering/git-actions", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Git status unavailable.");
      setData(d);
      setSelected(old => old.filter(x => d.files.some((f:FileEntry) => f.path === x)));
    } catch (e) { setError(e instanceof Error ? e.message : "Git status unavailable."); }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(t);
  }, [refresh]);

  async function act(action: "stage" | "commit" | "push") {
    if (busy) return;
    if (action === "stage" && !selected.length) { setError("Select files to stage."); return; }
    if (action === "commit" && !commitMessage.trim()) { setError("Enter a commit message."); return; }
    const warning = action === "stage"
      ? `Stage only these ${selected.length} selected files?`
      : action === "commit"
      ? `Create a LOCAL commit with message:\n\n${commitMessage}\n\nOnly currently staged files will be committed.`
      : `PUSH branch ${data?.branch} to origin on GitHub?\n\nThis is a remote operation. Continue?`;
    if (!window.confirm(warning)) return;
    setBusy(true); setError(""); setMessage(""); setDiff(null);
    try {
      const r = await fetch("/api/admin/engineering/git-actions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirmed: true, files: selected, message: commitMessage }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Git action failed.");
      setMessage(d.message);
      if (action === "commit") setCommitMessage("");
      setSelected([]);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Git action failed."); }
    finally { setBusy(false); }
  }

  async function review(file: string) {
    setDiff(null); setError("");
    try {
      const r = await fetch(`/api/admin/engineering/git-actions?diff=${encodeURIComponent(file)}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to load file diff.");
      setDiff(d);
    } catch (e) { setError(e instanceof Error ? e.message : "Diff unavailable."); }
  }

  return (
    <section id="git-manager" className="rounded-2xl border border-cyan-300/20 bg-cyan-300/[0.04] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Local repository · administrator approval required</p>
          <h2 className="mt-1 text-xl font-bold text-cyan-100">Git Repository Manager</h2>
          <p className="mt-1 text-sm text-slate-400">Review changes, selectively stage, commit locally, and push separately.</p>
        </div>
        <button onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-cyan-300/30 px-4 py-2 text-sm">Refresh status</button>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {message && <p role="status" className="mt-3 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</p>}

      {data && <>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <p className="text-sm font-semibold text-emerald-200">LOCAL GIT</p>
            <p className="mt-2 text-xs text-slate-400">Branch</p>
            <p className="break-all font-mono text-lg text-white">{data.branch || "Unknown"}</p>
            <p className="mt-2 text-xs text-slate-400">Changes: {data.files.length} · Staged: {data.staged} · Unstaged: {data.unstaged} · Untracked: {data.untracked}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <p className="text-sm font-semibold text-blue-200">GITHUB REMOTE</p>
            <p className="mt-2 text-sm">{data.connected ? "Origin configured" : "No origin remote"}</p>
            <p className="mt-1 break-all font-mono text-xs text-slate-400">{data.remote || "Not configured"}</p>
            <a href="https://github.com/AdnanSajjad786/viewers-tube" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-blue-300">Open GitHub repository ↗</a>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Changed-file review ({data.files.length})</h3>
            <span className="text-xs text-slate-400">{selected.length} selected</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            <button onClick={() => setSelected(data.files.map(f => f.path))} className="text-cyan-300">Select all listed</button>
            <button onClick={() => setSelected([])} className="text-slate-300">Clear selection</button>
          </div>
          <div className="mt-3 max-h-96 space-y-2 overflow-auto">
            {data.files.map(f => <div key={f.path} className="flex items-start gap-2 rounded-lg border border-white/5 p-2">
              <input type="checkbox" checked={selected.includes(f.path)} onChange={e => setSelected(old => e.target.checked ? [...old, f.path] : old.filter(x => x !== f.path))} aria-label={`Select ${f.path}`} className="mt-1"/>
              <span className="w-8 shrink-0 font-mono text-xs text-amber-300">{f.code}</span>
              <button onClick={() => void review(f.path)} className="min-w-0 break-all text-left font-mono text-xs text-slate-300 hover:text-cyan-200">{f.path} · review diff</button>
            </div>)}
            {!data.files.length && <p className="text-sm text-slate-400">Working tree clean.</p>}
          </div>
        </div>

        {diff && <div className="mt-4 rounded-xl border border-cyan-300/20 p-4">
          <div className="flex justify-between gap-2"><h3 className="break-all text-sm font-semibold">{diff.path}</h3><button onClick={() => setDiff(null)} className="text-xs text-slate-400">Close</button></div>
          <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-300">{diff.diff || "No textual diff available."}</pre>
        </div>}

        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => void act("stage")} disabled={busy || !selected.length} className="rounded-lg border border-cyan-300/30 px-4 py-2 text-sm font-semibold text-cyan-200 disabled:opacity-40">{busy ? "Working..." : `Stage selected (${selected.length})`}</button>
        </div>
        <div className="mt-4 rounded-xl border border-white/10 p-4">
          <label className="text-sm font-semibold" htmlFor="engineering-commit-message">Commit message</label>
          <input id="engineering-commit-message" value={commitMessage} onChange={e => setCommitMessage(e.target.value)} maxLength={200} placeholder="Describe this change" className="mt-2 w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white"/>
          <p className="mt-2 text-xs text-slate-400">Staged files: {data.stagedFiles.length}. Commit affects staged files only.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => void act("commit")} disabled={busy || !data.stagedFiles.length || !commitMessage.trim()} className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40">Confirm local commit</button>
            <button onClick={() => void act("push")} disabled={busy || !data.connected || !data.branch || data.files.length > 0} className="rounded-lg border border-amber-300/40 px-4 py-2 text-sm font-semibold text-amber-200 disabled:opacity-40">Confirm push to GitHub</button>
          </div>
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">No automatic staging, commit or push. Each operation requires a separate confirmation. Push is disabled until the working tree is clean. No reset, clean, checkout, force-push, fetch or pull action is provided. Latest commit: {data.lastCommit.hash} · {data.lastCommit.message} · Checked {new Date(data.checkedAt).toLocaleString()}.</p>
      </>}
    </section>
  );
}
