"use client";

import { useCallback, useEffect, useState } from "react";

type Snapshot = { id: string; createdAt: string; files: number; verified: boolean };
type State = {
  snapshots: Snapshot[];
  latest: Snapshot | null;
  differences: { name: string; changed: boolean }[];
  files: string[];
};

export default function ConfigurationRecoveryPanel() {
  const [data, setData] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/engineering/configuration", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load snapshots.");
      setData(result);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Refresh failed."); }
  }, []);

  const autoSync = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/engineering/configuration", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "auto-sync" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Automatic snapshot check failed.");
      if (result.created) setMessage("New automatic restore point saved and verified.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Automatic snapshot check failed."); }
  }, [refresh]);

  useEffect(() => {
    const initial = window.setTimeout(() => { void autoSync(); }, 0);
    const interval = window.setInterval(() => { void autoSync(); }, 30000);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); };
  }, [autoSync]);

  async function act(action: "save" | "restore") {
    if (busy) return;
    if (action === "restore" && !window.confirm(
      "RESTORE LAST KNOWN CONFIGURATION?\n\nThe current configuration will first be preserved as a permanent retained pre-restore safety copy. Files will be checksum-verified after restoration. The safety copy and all previous restore points will be retained. This does not restore source code, secrets, databases or environment files. Continue?"
    )) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/engineering/configuration", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirmed: action === "restore" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Operation failed.");
      setMessage(result.message);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Operation failed."); }
    finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-emerald-300/20 bg-emerald-300/[0.04] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Protected local restore points</p>
          <h2 className="mt-1 text-xl font-bold text-emerald-100">Configuration Recovery Centre</h2>
          <p className="mt-1 text-sm text-slate-400">Latest verified automatic snapshot · SHA-256 checks · retained pre-restore safety copy.</p>
        </div>
        <button onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-white/20 px-3 py-2 text-sm">Refresh</button>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button onClick={() => void act("save")} disabled={busy} className="rounded-lg bg-emerald-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50">
          {busy ? "Working..." : "Save Updated Configuration"}
        </button>
        <button onClick={() => void act("restore")} disabled={busy || !data?.latest?.verified} className="rounded-lg border border-amber-300/40 px-4 py-2 text-sm font-semibold text-amber-200 disabled:opacity-40">
          Restore to Last Known Configuration
        </button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {message && <p role="status" className="mt-3 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</p>}
      <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4">
        <h3 className="text-sm font-semibold">Latest restore point</h3>
        {data?.latest ? <>
          <p className="mt-2 break-all font-mono text-xs text-emerald-200">{data.latest.id}</p>
          <p className="mt-1 text-xs text-slate-400">{new Date(data.latest.createdAt).toLocaleString()} · {data.latest.files} files · {data.latest.verified ? "Verified" : "Unverified"}</p>
          <p className="mt-3 text-xs text-slate-400">Current differences: {data.differences.filter(x => x.changed).length} of {data.differences.length} files differ from this snapshot.</p>
          {data.differences.filter(x => x.changed).map(x => <p key={x.name} className="mt-1 break-all font-mono text-xs text-amber-200">{x.name} · changed</p>)}
        </> : <p className="mt-2 text-sm text-slate-400">No restore point saved yet; automatic baseline capture is running.</p>}
      </div>
      <div className="mt-4">
        <h3 className="text-sm font-semibold">Included configuration files</h3>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">{(data?.files ?? []).map(f => <li key={f} className="break-all font-mono text-xs text-slate-400">{f}</li>)}</ul>
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">Automatic checks run every 30 seconds while this dashboard is open. Every verified restore point is retained; automatic checks create a new point only when the approved configuration changes. Storage is local and outside the source tree. Environment files, credentials, secrets, databases and application source are excluded. Restore does not run migrations, install packages, restart services or deploy.</p>
    </section>
  );
}
