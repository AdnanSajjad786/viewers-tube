"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

type PreviewState = {
  status: string;
  active: boolean;
  listening: boolean;
  httpReady: boolean;
  httpStatus: number | null;
  serviceState: string;
  serviceSubState: string;
  detail: string;
};

const subscribeToLocation = () => () => {};
const getLocalLocation = () =>
  ["localhost", "127.0.0.1"].includes(window.location.hostname) &&
  window.location.port === "3001";
const getServerLocation = () => false;

export default function PreviewControlPanel() {
  const local = useSyncExternalStore(
    subscribeToLocation,
    getLocalLocation,
    getServerLocation
  );
  const [state, setState] = useState<PreviewState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const requestPreview = useCallback(async (
    action: "status" | "start" | "stop"
  ) => {
    const tokenResponse = await fetch(
      "/api/repair-centre/local-diagnostic-token",
      { method: "POST", cache: "no-store" }
    );

    if (!tokenResponse.ok) {
      throw new Error(`Administrator authorization failed (${tokenResponse.status}).`);
    }

    const tokenData = await tokenResponse.json();

    const response = await fetch("http://127.0.0.1:8091/preview", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${tokenData.token}`
      },
      body: JSON.stringify({
        action,
        ...(action === "start" ? { confirm: "START_VIEWERS_TUBE_PREVIEW" } : {}),
        ...(action === "stop" ? { confirm: "STOP_VIEWERS_TUBE_PREVIEW" } : {})
      }),
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `Preview request failed (${response.status}).`);
    }

    return data as PreviewState;
  }, []);

  const refresh = useCallback(async () => {
    if (!local) return;

    try {
      const result = await requestPreview("status");
      setState(result);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Preview status unavailable.");
    }
  }, [local, requestPreview]);

  useEffect(() => {
    if (!local) return;

    // Defer the initial network refresh until after the effect commits.
    const initial = window.setTimeout(() => {
      void refresh();
    }, 0);

    const interval = window.setInterval(() => {
      void refresh();
    }, 15000);

    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [local, refresh]);

  async function perform(action: "start" | "stop") {
    const prompt = action === "start"
      ? "Start Cloudflare Preview on port 8787? This will use additional laptop resources."
      : "Stop Cloudflare Preview and close port 8787?";

    if (!window.confirm(prompt)) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await requestPreview(action);
      setState(result);
      setMessage(result.detail);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Preview operation failed.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const healthy = state?.status === "healthy";
  const inactive = state?.status === "inactive";

  return (
    <div className="rounded-2xl border border-cyan-300/20 bg-[#0c1322] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">
            On-demand infrastructure
          </p>
          <h2 className="mt-2 text-xl font-bold text-white">
            Cloudflare Preview · Port 8787
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Starts only when you request it. Never automatically started by routine monitoring.
          </p>
        </div>

        <span className={`rounded-full border px-3 py-2 text-xs font-bold ${
          healthy
            ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
            : inactive
              ? "border-slate-400/30 bg-slate-400/10 text-slate-300"
              : "border-amber-400/30 bg-amber-400/10 text-amber-300"
        }`}>
          {healthy ? "READY" : inactive ? "OFF" : state ? "CHECK REQUIRED" : "CHECKING"}
        </span>
      </div>

      {!local ? (
        <p className="mt-5 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-200">
          Service controls are available only from the local administrator dashboard at localhost:3001.
        </p>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-xs text-slate-500">Systemd service</p>
              <p className="mt-1 font-semibold text-white">
                {state?.serviceState ?? "Checking"}
              </p>
              <p className="text-xs text-slate-500">{state?.serviceSubState ?? ""}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-xs text-slate-500">Port 8787</p>
              <p className="mt-1 font-semibold text-white">
                {state ? state.listening ? "Listening" : "Closed" : "Checking"}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-xs text-slate-500">HTTP readiness</p>
              <p className="mt-1 font-semibold text-white">
                {state?.httpReady ? `Ready · ${state.httpStatus}` : state ? "Not ready" : "Checking"}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy || !state || state.active}
              onClick={() => void perform("start")}
              className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-5 py-3 text-sm font-bold text-emerald-200 transition hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Working..." : "Start Preview"}
            </button>

            <button
              type="button"
              disabled={busy || !state || (!state.active && !state.listening)}
              onClick={() => void perform("stop")}
              className="rounded-xl border border-red-400/40 bg-red-400/10 px-5 py-3 text-sm font-bold text-red-200 transition hover:bg-red-400/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Stop Preview
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void refresh()}
              className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-slate-200 hover:bg-white/5 disabled:opacity-40"
            >
              Refresh status
            </button>
          </div>

          {message && (
            <p role="status" className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm text-slate-300">
              {message}
            </p>
          )}
        </>
      )}
    </div>
  );
}
