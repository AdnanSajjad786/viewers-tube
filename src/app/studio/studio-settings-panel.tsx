"use client";

import { useEffect, useState } from "react";

type Settings = {
  creatorDefaultVisibility: string; creatorDefaultLanguage: string;
  creatorCommentsEnabled: boolean; notifyUploadStatus: boolean;
  notifyLiveEvents: boolean; notifyPublishing: boolean;
};
const defaults: Settings = {
  creatorDefaultVisibility: "PUBLIC", creatorDefaultLanguage: "en",
  creatorCommentsEnabled: true, notifyUploadStatus: true,
  notifyLiveEvents: true, notifyPublishing: true,
};

export function StudioSettingsPanel() {
  const [value, setValue] = useState<Settings>(defaults);
  const [status, setStatus] = useState("Loading saved settings…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/studio/settings", { cache: "no-store" }).then(async r => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to load settings.");
      if (active) { setValue({ ...defaults, ...d }); setStatus("Your saved settings are loaded."); }
    }).catch(e => { if (active) setStatus(e.message || "Unable to load settings."); });
    return () => { active = false; };
  }, []);

  function update<K extends keyof Settings>(key: K, next: Settings[K]) {
    setValue(old => ({ ...old, [key]: next }));
  }
  async function save() {
    setBusy(true); setStatus("Saving…");
    try {
      const r = await fetch("/api/studio/settings", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Save failed.");
      setValue({ ...defaults, ...d.settings });
      setStatus("Saved to your account.");
    } catch (e) { setStatus(e instanceof Error ? e.message : "Save failed."); }
    finally { setBusy(false); }
  }
  const toggle = (key: "creatorCommentsEnabled" | "notifyUploadStatus" | "notifyLiveEvents" | "notifyPublishing", label: string) =>
    <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-700/70 bg-slate-950/50 p-3 text-sm text-slate-200">
      {label}<input type="checkbox" checked={value[key]} onChange={e => update(key, e.target.checked)} className="h-5 w-5 accent-cyan-400" />
    </label>;

  return <section className="space-y-5 p-4 sm:p-6">
    <div><p className="text-xs uppercase tracking-[.2em] text-cyan-300">Creator preferences</p>
      <h2 className="text-2xl font-bold text-white">Studio Settings</h2>
      <p className="text-sm text-slate-400">These preferences are saved to your account.</p></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2 text-sm text-slate-300">Default upload visibility
        <select value={value.creatorDefaultVisibility} onChange={e => update("creatorDefaultVisibility", e.target.value)}
          className="w-full rounded-xl border border-slate-600 bg-slate-950 p-3 text-white">
          <option value="PUBLIC">Public</option><option value="UNLISTED">Unlisted</option><option value="PRIVATE">Private</option>
        </select>
      </label>
      <label className="space-y-2 text-sm text-slate-300">Default language
        <select value={value.creatorDefaultLanguage} onChange={e => update("creatorDefaultLanguage", e.target.value)}
          className="w-full rounded-xl border border-slate-600 bg-slate-950 p-3 text-white">
          <option value="en">English</option><option value="ur">Urdu</option><option value="ar">Arabic</option>
          <option value="hi">Hindi</option><option value="es">Spanish</option><option value="fr">French</option>
        </select>
      </label>
    </div>
    <div className="space-y-2"><h3 className="font-semibold text-white">Channel preferences</h3>
      {toggle("creatorCommentsEnabled", "Allow comments by default")}
      <h3 className="pt-3 font-semibold text-white">Notification preferences</h3>
      {toggle("notifyUploadStatus", "Upload and processing updates")}
      {toggle("notifyLiveEvents", "Live-stream setup events")}
      {toggle("notifyPublishing", "Publishing updates")}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <button disabled={busy} onClick={save} className="rounded-xl bg-cyan-300 px-5 py-2.5 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Saving…" : "Save settings"}</button>
      <p role="status" className="text-sm text-slate-400">{status}</p>
    </div>
  </section>;
}
