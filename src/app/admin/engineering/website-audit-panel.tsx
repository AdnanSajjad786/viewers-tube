"use client";

import { useCallback, useEffect, useState } from "react";

type Report = { name: string; bytes: number; modified: string };
type Status = {
  service?: string;
  status?: string;
  execution?: string;
  reports?: Report[];
  targets?: string[];
  message?: string;
};

const environments = [
  { value: "http://localhost:3001", label: "Local website · localhost:3001" },
  { value: "http://192.168.100.72:3001", label: "Local network · 192.168.100.72:3001" },
  { value: "http://localhost:8787", label: "Cloudflare Preview · localhost:8787 (when running)" },
  { value: "https://web.adnansajjadnew786.workers.dev", label: "Production · Cloudflare Worker" }
];

const tools = [
  { action: "siteone", name: "SiteOne Crawler", description: "Crawl pages, links, site structure and technical SEO. Saves HTML and JSON reports." },
  { action: "playwright", name: "Playwright", description: "Test routes and browser errors in Chromium, Firefox and WebKit." },
  { action: "lighthouse", name: "Google Lighthouse", description: "Measure performance, accessibility, best practices and SEO." },
  { action: "zap", name: "OWASP ZAP", description: "Passive baseline security scan only. No active attack scan." }
] as const;

type AuditAction = typeof tools[number]["action"];

export default function WebsiteAuditPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [target, setTarget] = useState(environments[0].value);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<unknown>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/website-audit", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Audit status unavailable.");
      setStatus(data);
      if (data.message) setMessage(data.message);
    } catch (error) {
      setStatus(null);
      setMessage(String(error));
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(() => refresh()); }, [refresh]);

  async function runAudit(action: AuditAction) {
    setBusy(action);
    setMessage("");
    setResult(null);
    try {
      const response = await fetch("/api/admin/website-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, target })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Audit failed.");
      setResult(data.result ?? data);
      setMessage(`${tools.find(tool => tool.action === action)?.name} finished.`);
      await refresh();
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="rounded-3xl border border-cyan-300/20 bg-[#0b1423] p-5 sm:p-7">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Local on-demand audit tools</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-black">Website Audit Centre</h2>
        <span className={`rounded-full border px-3 py-2 text-xs ${status?.status === "ready" ? "border-emerald-300/30 text-emerald-200" : "border-amber-300/30 text-amber-200"}`}>
          {status?.status === "ready" ? "Local runner ready" : "Local runner unavailable"}
        </span>
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-400">
        Run free technical, browser, performance and passive security audits against the four approved environments. Audit tools execute locally; the Cloudflare Worker does not launch programs on your laptop. Findings are reports only. Website fixes require separate administrator approval.
      </p>

      <label className="mt-5 block text-sm font-semibold text-slate-300" htmlFor="audit-environment">Select website environment</label>
      <select id="audit-environment" value={target} onChange={event => setTarget(event.target.value)} className="mt-2 w-full rounded-lg border border-white/15 bg-[#101b2b] px-3 py-3 text-sm text-white">
        {environments.map(env => <option key={env.value} value={env.value}>{env.label}</option>)}
      </select>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {tools.map(tool => (
          <article key={tool.action} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
            <h3 className="font-bold">{tool.name}</h3>
            <p className="mt-2 min-h-16 text-sm text-slate-400">{tool.description}</p>
            <button disabled={!!busy || status?.status !== "ready"} onClick={() => void runAudit(tool.action)} className="mt-4 w-full rounded-lg bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
              {busy === tool.action ? "Running…" : `Run ${tool.name}`}
            </button>
          </article>
        ))}
      </div>

      {target.endsWith(":8787") && <p className="mt-4 text-xs text-amber-200">Preview must already be running. This audit tool will not start or stop it.</p>}
      {target.includes("workers.dev") && <p className="mt-4 text-xs text-amber-200">Production can be selected as a scan target, but the audit API itself runs locally only.</p>}
      {message && <p role="status" className="mt-5 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-slate-200">{message}</p>}

      {result != null && (() => {
        const data = result && typeof result === "object" ? result as Record<string, unknown> : {};
        const stats = data.stats && typeof data.stats === "object" ? data.stats as Record<string, unknown> : {};
        const statuses = stats.countByStatus && typeof stats.countByStatus === "object" ? stats.countByStatus as Record<string, unknown> : {};
        const summary = data.summary && typeof data.summary === "object" ? data.summary as Record<string, unknown> : {};
        const items = Array.isArray(summary.items) ? summary.items as Array<Record<string, unknown>> : [];
        const quality = data.qualityScores && typeof data.qualityScores === "object" ? data.qualityScores as Record<string, unknown> : {};
        const qualityCategories = Array.isArray(quality.categories) ? quality.categories as Array<Record<string, unknown>> : [];
        const lighthouseCategories = data.categories && typeof data.categories === "object" ? data.categories as Record<string, unknown> : {};
        const critical = items.filter(item => item.status === "CRITICAL");
        const warnings = items.filter(item => item.status === "WARNING");
        const notices = items.filter(item => item.status === "NOTICE");
        const metrics: Array<{label: string; value: string}> = [];
        if (stats.totalUrls != null) metrics.push({label: "URLs checked", value: String(stats.totalUrls)});
        if (statuses["404"] != null) metrics.push({label: "404 errors", value: String(statuses["404"])});
        if (statuses["200"] != null) metrics.push({label: "HTTP 200", value: String(statuses["200"])});
        if (critical.length || warnings.length || notices.length) {
          metrics.push({label: "Critical", value: String(critical.length)});
          metrics.push({label: "Warnings", value: String(warnings.length)});
        }
        for (const category of qualityCategories) {
          if (category.name && typeof category.score === "number") metrics.push({label: String(category.name), value: `${Math.round(category.score * 10)}/10`});
        }
        for (const [key, category] of Object.entries(lighthouseCategories)) {
          if (category && typeof category === "object" && typeof (category as Record<string, unknown>).score === "number") {
            metrics.push({label: key.replace(/([A-Z])/g, " $1"), value: `${Math.round(Number((category as Record<string, unknown>).score) * 100)}/100`});
          }
        }
        const findings = [...critical, ...warnings, ...notices].slice(0, 5);
        const playwrightResults = Array.isArray(data.results) ? data.results : [];
        if (!metrics.length) metrics.push({label: "Result sections", value: String(Object.keys(data).length)});
        const title = String(data.scanner || data.type || "Audit");
        return (
          <section className="mt-4 rounded-xl border border-cyan-300/20 bg-black/25 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-cyan-100">Audit summary · {title}</h3>
              <span className="text-xs text-slate-400">Detailed report preserved below</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {metrics.slice(0, 9).map((metric, index) => (
                <div key={`${metric.label}-${index}`} className="rounded-lg border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-xs text-slate-400">{metric.label}</p>
                  <p className="mt-1 text-lg font-bold text-white">{metric.value}</p>
                </div>
              ))}
            </div>
            {findings.length > 0 ? (
              <div className="mt-4">
                <h4 className="text-sm font-semibold text-white">Top findings</h4>
                <ul className="mt-2 space-y-2">
                  {findings.map((item, index) => (
                    <li key={index} className="rounded-lg border border-white/10 p-3 text-sm text-slate-300">
                      <span className={item.status === "CRITICAL" ? "font-bold text-red-300" : item.status === "WARNING" ? "font-bold text-amber-200" : "font-bold text-slate-400"}>{String(item.status || "INFO")}: </span>
                      {String(item.text || item.message || "Finding details unavailable")}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">Showing up to five findings. Open Full details for everything.</p>
              </div>
            ) : playwrightResults.length > 0 ? (
              <p className="mt-3 text-sm text-slate-300">{playwrightResults.length} browser test result entries recorded. Open Full details to inspect individual tests.</p>
            ) : (
              <p className="mt-3 text-sm text-slate-400">Summary metrics are shown when provided by the audit tool. Open Full details for the complete result.</p>
            )}
            <details className="mt-4 rounded-lg border border-white/10 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-cyan-200">Full details · raw audit result</summary>
              <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-300">{JSON.stringify(result, null, 2)}</pre>
            </details>
          </section>
        );
      })()}

      <div className="mt-7 border-t border-white/10 pt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold">Saved audit reports</h3>
          <button onClick={() => void refresh()} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300">Refresh</button>
        </div>
        {!status?.reports?.length ? <p className="mt-3 text-sm text-slate-500">No saved reports yet.</p> :
          <ul className="mt-3 divide-y divide-white/10">
            {status.reports.map(report => (
              <li key={report.name} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span className="break-all text-slate-200">{report.name}</span>
                <span className="text-xs text-slate-500">{new Date(report.modified).toLocaleString()} · {Math.ceil(report.bytes / 1024)} KB</span>
              </li>
            ))}
          </ul>}
      </div>
    </section>
  );
}
