"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Agent = {
  id: string;
  deviceName: string;
  platform: string;
  lastSeenAt?: string | null;
  disabledAt?: string | null;
  online?: boolean;
};

export default function AgentsClient() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [code, setCode] = useState("");
  const [streamId, setStreamId] = useState("");
  const [destination, setDestination] = useState("TWITCH");
  const [enabled, setEnabled] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (url: string, init?: RequestInit) => {
    const response = await fetch(url, {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers || {}) },
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await request("/api/studio/live/agents");
      setAgents(Array.isArray(data) ? data : data.agents || []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load agents.");
    }
  }, [request]);

  useEffect(() => {
    void Promise.resolve().then(() => refresh());
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function createCode() {
    setBusy(true);
    setMessage("");
    try {
      const data = await request("/api/studio/live/agents", {
        method: "POST",
        body: "{}",
      });
      const value = data.code || data.pairingCode;
      if (typeof value === "string") setCode(value);
      else setMessage("Pairing code created, but the API response did not include its code.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create pairing code.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    try {
      await request("/api/studio/live/agents", {
        method: "DELETE",
        body: JSON.stringify({ id }),
      });
      setMessage("Device revoked.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not revoke device.");
    } finally {
      setBusy(false);
    }
  }

  async function updateRelay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!streamId.trim()) {
      setMessage("Enter the live stream ID.");
      return;
    }
    setBusy(true);
    try {
      await request(`/api/studio/live/${encodeURIComponent(streamId.trim())}/relays`, {
        method: "PUT",
        body: JSON.stringify({ destination, enabled }),
      });
      setMessage(`${destination} relay setting updated.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update relay.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <header className="space-y-2">
        <Link
          href="/studio/live"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline"
        >
          ← Back to Live Studio
        </Link>
        <p className="text-sm font-medium text-blue-600">STUDIO · LIVE</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Creator Agent Control</h1>
        <p className="max-w-3xl text-sm text-gray-600 dark:text-gray-300">
          Pair your own computer, monitor connected devices, and manage independent destination relays.
        </p>
      </header>

      {message && (
        <div role="status" className="rounded-lg border p-3 text-sm">
          {message}
        </div>
      )}

      <section className="rounded-xl border p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Pair a desktop agent</h2>
            <p className="text-sm text-gray-500">Create a temporary, single-use pairing code.</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={createCode}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Generate pairing code
          </button>
        </div>
        {code && (
          <div className="mt-4 rounded-lg bg-gray-100 p-4 dark:bg-gray-800">
            <p className="text-xs text-gray-500">ONE-TIME PAIRING CODE</p>
            <p className="break-all font-mono text-2xl font-bold tracking-widest">{code}</p>
            <p className="mt-2 text-xs text-gray-500">Use this code once on the computer running the agent.</p>
          </div>
        )}
      </section>

      <section className="rounded-xl border p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Your devices</h2>
            <p className="text-sm text-gray-500">Device status refreshes automatically.</p>
          </div>
          <button type="button" onClick={() => void refresh()} className="rounded-lg border px-3 py-2 text-sm">
            Refresh
          </button>
        </div>
        <div className="space-y-3">
          {agents.length === 0 && <p className="text-sm text-gray-500">No paired devices found.</p>}
          {agents.map((agent) => (
            <div key={agent.id} className="flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="break-words font-medium">{agent.deviceName}</p>
                <p className="text-xs text-gray-500">{agent.platform} · {agent.id}</p>
                <p className="mt-1 text-xs">
                  {agent.disabledAt ? "Revoked" : agent.online ? "Online" : "Offline"}
                  {agent.lastSeenAt ? ` · Last seen ${new Date(agent.lastSeenAt).toLocaleString()}` : ""}
                </p>
              </div>
              {!agent.disabledAt && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revoke(agent.id)}
                  className="rounded-lg border border-red-300 px-3 py-2 text-sm text-red-600 disabled:opacity-50"
                >
                  Revoke device
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border p-4 sm:p-5">
        <h2 className="text-lg font-semibold">Destination relay controls</h2>
        <p className="mb-4 text-sm text-gray-500">
          Enter the live stream ID from Studio. Each destination is managed independently.
        </p>
        <form onSubmit={updateRelay} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>Live stream ID</span>
            <input
              value={streamId}
              onChange={(event) => setStreamId(event.target.value)}
              required
              className="w-full rounded-lg border bg-transparent px-3 py-2"
              placeholder="Live stream ID"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span>Destination</span>
            <select
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              className="w-full rounded-lg border bg-transparent px-3 py-2"
            >
              <option value="TWITCH">Twitch</option>
              <option value="ONESTREAM">OneStream</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
            Enable this destination relay
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-fit rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2"
          >
            Save relay setting
          </button>
        </form>
      </section>

      <section className="rounded-xl border p-4 text-sm sm:p-5">
        <h2 className="font-semibold">Desktop agent setup</h2>
        <p className="mt-2 text-gray-600 dark:text-gray-300">
          The agent requires Node.js 20+, FFmpeg, and a local RTMP ingest service.
          Open the project&apos;s <code>agent/README.md</code> for Windows, Linux,
          and macOS setup commands. Keep the computer running while relaying.
        </p>
      </section>
    </main>
  );
}
