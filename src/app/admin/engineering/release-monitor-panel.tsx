"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Attempt = { id: string; attempt: number; status: string; startedAt: string; completedAt: string | null; output: string | null; error: string | null };
type Gate = { id: string; gateNumber: number; gateKey: string; title: string; status: string; attemptCount: number; output: string | null; error: string | null; attempts: Attempt[] };
type Release = { id: string; status: string; startedAt: string; completedAt: string | null; gitBranch: string | null; gitCommit: string | null; gates: Gate[] };
type Payload = { releases: Release[]; checkedAt: string };

const statusStyle: Record<string, string> = {
  SUCCESS: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  RUNNING: "border-blue-400/30 bg-blue-400/10 text-blue-200",
  FAILED: "border-red-400/30 bg-red-400/10 text-red-200",
  PENDING: "border-amber-400/20 bg-amber-400/5 text-amber-200",
};

const approvalGates = new Set([11, 14, 15, 16, 18]);

export default function ReleaseMonitorPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedArchiveIds, setSelectedArchiveIds] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/engineering/releases", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      setData(result);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load release history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const active = useMemo(() => data?.releases.find((release) => release.status === "RUNNING") ?? null, [data]);
  const allCompleted = useMemo(() => data?.releases.filter((release) => release.status === "COMPLETED") ?? [], [data]);
  const completed = allCompleted.slice(0, 10);
  const olderCompleted = allCompleted.slice(10);
  const verified = active?.gates.filter((gate) => gate.status === "SUCCESS").length ?? 0;

  async function act(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/engineering/releases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Release action failed.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Release action failed.");
    } finally {
      setBusy(false);
    }
  }

  function recordGate(release: Release, gate: Gate, action: "complete" | "fail") {
    const evidence = window.prompt(action === "complete" ? `Enter verification evidence for Gate ${gate.gateNumber}:` : `Describe the failure for Gate ${gate.gateNumber}:`);
    if (!evidence?.trim()) return;
    const approvalConfirmed = approvalGates.has(gate.gateNumber) && action === "complete"
      ? window.confirm("I explicitly approve recording this sensitive gate as verified. This records approval only; it does not execute a migration, commit, push, preview, or deployment.")
      : false;
    if (approvalGates.has(gate.gateNumber) && action === "complete" && !approvalConfirmed) return;
    void act({ action, releaseId: release.id, gateId: gate.id, evidence, approvalConfirmed });
  }

  return (
    <section className="rounded-2xl border border-cyan-300/20 bg-cyan-300/[0.035] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Persistent release workflow</p>
          <h2 className="mt-1 text-xl font-bold text-cyan-100">VIEWERS TUBE Release Monitor</h2>
          <p className="mt-1 text-sm text-slate-400">18 sequential gates · timestamped attempts · evidence-based status</p>
        </div>
        <button type="button" disabled={busy || loading || Boolean(active)} onClick={() => {
          if (window.confirm("Create a new release with 18 pending gates?")) void act({ action: "create" });
        }} className="rounded-lg border border-cyan-300/30 px-4 py-2 text-sm font-semibold text-cyan-200 disabled:opacity-40">
          {active ? "Release active" : "Start new release"}
        </button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      {loading && <p className="mt-4 text-sm text-slate-400">Loading persisted release history…</p>}

      {active && (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4">
            <div>
              <p className="text-xs text-slate-400">Active release · {active.id}</p>
              <p className="mt-1 text-sm text-slate-200">Started {new Date(active.startedAt).toLocaleString()}</p>
            </div>
            <p className="text-lg font-bold text-cyan-200">{verified} / 18 verified</p>
          </div>
          {active.gates.some((gate) => gate.status === "FAILED") && !active.gates.some((gate) => gate.status === "RUNNING") && (
            <div className="mt-4 rounded-xl border border-red-400/25 bg-red-400/5 p-3">
              <p className="text-sm text-red-200">A gate has failed and no attempt is currently running.</p>
              <button disabled={busy} onClick={() => {
                if (window.confirm("Close this failed release? Its gates and attempt evidence will be retained in history.")) void act({ action: "close-failed", releaseId: active.id });
              }} className="mt-2 rounded-lg border border-red-300/30 px-3 py-2 text-xs font-semibold text-red-200 disabled:opacity-40">
                Close failed release
              </button>
            </div>
          )}
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${verified / 18 * 100}%` }} />
          </div>
          <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
            {active.gates.map((gate) => (
              <div key={gate.id} className="border-b border-white/10 p-4 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/15 text-xs font-bold">{gate.gateNumber}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-200">{gate.title}</p>
                      <p className="text-xs text-slate-500">{gate.attemptCount} attempt(s)</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusStyle[gate.status] || statusStyle.PENDING}`}>{gate.status}</span>
                    {gate.status !== "SUCCESS" && gate.status !== "RUNNING" && (
                      <button disabled={busy} onClick={() => void act({ action: "start", releaseId: active.id, gateId: gate.id })} className="rounded-lg border border-blue-300/30 px-3 py-1.5 text-xs font-semibold text-blue-200 disabled:opacity-40">
                        {gate.status === "FAILED" ? "Retry gate" : "Start gate"}
                      </button>
                    )}
                    {gate.status === "RUNNING" && (
                      <>
                        <button disabled={busy} onClick={() => recordGate(active, gate, "complete")} className="rounded-lg border border-emerald-300/30 px-3 py-1.5 text-xs font-semibold text-emerald-200 disabled:opacity-40">Record success</button>
                        <button disabled={busy} onClick={() => recordGate(active, gate, "fail")} className="rounded-lg border border-red-300/30 px-3 py-1.5 text-xs font-semibold text-red-200 disabled:opacity-40">Record failure</button>
                      </>
                    )}
                  </div>
                </div>
                {gate.output && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-slate-400">Evidence: {gate.output}</p>}
                {gate.attempts.length > 0 && (
                  <details className="mt-2 text-xs text-slate-500">
                    <summary className="cursor-pointer">Attempt history ({gate.attempts.length} recent)</summary>
                    <ul className="mt-2 space-y-1">
                      {gate.attempts.map((attempt) => <li key={attempt.id}>#{attempt.attempt} · {attempt.status} · {new Date(attempt.startedAt).toLocaleString()} {attempt.output ? `· ${attempt.output}` : ""}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {!loading && !active && !error && <p className="mt-5 rounded-xl border border-white/10 p-4 text-sm text-slate-400">No active release. Start a new release to initialize all 18 pending gates.</p>}

      <div className="mt-6">
        <h3 className="text-sm font-bold text-slate-200">Completed release archive · latest 10</h3>
        {completed.length ? (
          <div className="mt-3 space-y-2">
            {completed.map((release) => (
              <div key={release.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-3 text-xs">
                <span className="font-mono text-slate-300">{release.id}</span>
                <span className="text-emerald-300">{release.gates.filter((gate) => gate.status === "SUCCESS").length}/18 gates</span>
                <span className="text-slate-500">{release.completedAt ? new Date(release.completedAt).toLocaleString() : "Completion time unavailable"}</span>
              </div>
            ))}
          </div>
        ) : <p className="mt-2 text-xs text-slate-500">No completed releases archived yet.</p>}
      </div>
      {olderCompleted.length > 0 && (
        <div className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/[0.035] p-4">
          <h3 className="text-sm font-bold text-amber-200">Older completed history · deletion review</h3>
          <p className="mt-1 text-xs text-slate-400">The newest 10 completed releases are protected. Select only older completed records for removal.</p>
          <div className="mt-3 space-y-2">
            {olderCompleted.map((release) => (
              <label key={release.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 p-3 text-xs">
                <input type="checkbox" checked={selectedArchiveIds.includes(release.id)} disabled={busy} onChange={(event) => setSelectedArchiveIds((current) => event.target.checked ? [...current, release.id] : current.filter((id) => id !== release.id))} />
                <span className="min-w-0 flex-1 font-mono text-slate-300">{release.id}</span>
                <span className="text-slate-500">{release.completedAt ? new Date(release.completedAt).toLocaleString() : "Date unavailable"}</span>
              </label>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-400">{selectedArchiveIds.length} selected · {olderCompleted.length} older completed releases available</p>
          <button disabled={busy || selectedArchiveIds.length === 0} onClick={() => {
            const ids = selectedArchiveIds.filter((id) => olderCompleted.some((release) => release.id === id));
            if (!ids.length) return;
            if (window.confirm(`Permanently delete ${ids.length} selected older completed release record(s) and their gate/attempt history? The latest 10 completed releases and active release are protected.`)) {
              void act({ action: "clear-history", releaseIds: ids, approvalConfirmed: true }).then(() => setSelectedArchiveIds([]));
            }
          }} className="mt-3 rounded-lg border border-red-300/30 px-3 py-2 text-xs font-semibold text-red-200 disabled:opacity-40">
            Preview selection and confirm deletion
          </button>
        </div>
      )}
      <p className="mt-4 text-xs leading-5 text-slate-500">Sensitive gates record explicit approval and evidence only. This monitor never performs Git, database, preview, or deployment operations. Active and latest 10 completed releases are protected from archive cleanup.</p>
    </section>
  );
}
