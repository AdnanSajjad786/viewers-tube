"use client";

import { useCallback, useState } from "react";

type BridgeStatus = {
  ready?: boolean;
  transport?: string;
  processRunning?: boolean;
  sessionCreated?: boolean;
  sandboxRequested?: boolean;
  permissionPolicy?: string;
};

type ApiResult = {
  error?: string;
  sessionId?: string;
  created?: boolean;
  result?: unknown;
};

export function AntigravityWorkspace() {
  const [task, setTask] = useState("");
  const [status, setStatus] = useState<BridgeStatus | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [checked, setChecked] = useState(false);

  const api = useCallback(async (method: "GET" | "POST", body?: Record<string, unknown>) => {
    const response = await fetch("/api/ai-command-centre/antigravity", {
      method,
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({})) as ApiResult & BridgeStatus;
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }, []);

  const refresh = useCallback(async () => {
    setBusy("status");
    setError("");
    try {
      const data = await api("GET");
      setStatus(data);
      if (!data.sessionCreated) setSessionId("");
      setChecked(true);
    } catch (cause) {
      setStatus(null);
      setError(cause instanceof Error ? cause.message : "Unable to check bridge.");
      setChecked(true);
    } finally {
      setBusy("");
    }
  }, [api]);

  async function createSession() {
    setBusy("session");
    setError("");
    setOutput("");
    try {
      const data = await api("POST", { action: "session" });
      setSessionId(data.sessionId || "");
      setOutput("ACP session created successfully. No prompt has been sent.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Session creation failed.");
    } finally {
      setBusy("");
    }
  }

  async function sendTask() {
    if (!task.trim()) {
      setError("Enter an engineering task first.");
      return;
    }
    if (!window.confirm("Send this task to Antigravity? This may use your Google account quota.")) return;

    setBusy("prompt");
    setError("");
    setOutput("");
    try {
      const data = await api("POST", { action: "prompt", text: task.trim() });
      setSessionId(data.sessionId || sessionId);
      setOutput(typeof data.result === "string"
        ? data.result
        : JSON.stringify(data.result ?? data, null, 2));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Prompt request failed.");
    } finally {
      setBusy("");
    }
  }

  async function stopAgent() {
    if (!window.confirm("Stop the local Antigravity agent and its active session?")) return;
    setBusy("stop");
    setError("");
    try {
      await api("POST", { action: "stop" });
      setSessionId("");
      setOutput("Antigravity agent stopped.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to stop agent.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-violet-300/25 bg-[#100e20] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">✦</span>
            <h2 className="text-lg font-bold text-violet-100">Antigravity Workspace</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Local ACP agent · Administrator API · Sandboxed workspace
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs ${
          status?.processRunning
            ? "border-emerald-300/30 text-emerald-200"
            : "border-amber-300/30 text-amber-200"
        }`}>
          {status?.processRunning ? "Agent running" : checked ? "Agent offline" : "Checking"}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/25 p-3">
          <p className="text-xs font-semibold text-slate-300">Agent</p>
          <p className="mt-2 text-sm text-white">Antigravity CLI (agy)</p>
          <p className="mt-1 break-all text-xs text-slate-500">
            /home/adnan/.local/bin/agy
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/25 p-3">
          <p className="text-xs font-semibold text-slate-300">Project workspace</p>
          <p className="mt-2 break-all text-sm text-white">/home/adnan/viewers-tube/web</p>
          <p className="mt-1 text-xs text-slate-500">AI workspace: /home/adnan/viewers-tube/ai</p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-300">ACP connection</p>
          <button type="button" onClick={() => void refresh()} disabled={!!busy}
            className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white disabled:opacity-50">
            {busy === "status" ? "Checking…" : "Check connection"}
          </button>
        </div>
        <div className="mt-3 space-y-1 text-xs text-slate-400">
          <p>Transport: {status?.transport || "Not connected"}</p>
          <p>Session: {status?.sessionCreated ? "Created" : "Not created"}</p>
          <p>Sandbox requested: {status ? (status.sandboxRequested ? "Yes" : "No") : "Unknown"}</p>
          <p>Permission policy: {status?.permissionPolicy || "Unavailable"}</p>
          {sessionId && <p className="break-all">Session ID: {sessionId}</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void createSession()} disabled={!!busy || !!status?.sessionCreated}
            className="rounded-lg bg-violet-300 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">
            {busy === "session" ? "Connecting…" : "Create session"}
          </button>
          <button type="button" onClick={() => void stopAgent()} disabled={!!busy || !status?.processRunning}
            className="rounded-lg border border-rose-300/30 px-4 py-2 text-xs text-rose-200 disabled:opacity-50">
            {busy === "stop" ? "Stopping…" : "Stop agent"}
          </button>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="agy-workspace-task" className="text-xs font-semibold text-slate-300">
          Engineering task
        </label>
        <textarea id="agy-workspace-task" value={task} onChange={event => setTask(event.target.value)}
          maxLength={12000} rows={4}
          placeholder="Describe a task for Antigravity in VIEWERS TUBE..."
          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm text-white outline-none focus:border-violet-300/50" />
        <button type="button" onClick={() => void sendTask()}
          disabled={!!busy || !task.trim() || !status?.processRunning}
          className="mt-2 rounded-lg bg-emerald-300 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">
          {busy === "prompt" ? "Waiting for Antigravity…" : "Send task to Antigravity"}
        </button>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Sending a task requires an explicit click and confirmation. Google account quota may be used.
          Permission requests are currently denied by default; no actions are automatically approved.
        </p>
      </div>

      {error && <p role="alert" className="mt-3 whitespace-pre-wrap text-xs text-rose-300">{error}</p>}
      {output && (
        <div className="mt-4 rounded-xl border border-emerald-300/20 bg-black/25 p-3">
          <p className="text-xs font-semibold text-emerald-200">Agent response</p>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-200">{output}</pre>
        </div>
      )}
    </section>
  );
}
