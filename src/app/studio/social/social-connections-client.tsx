"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Provider =
  | "facebook"
  | "instagram"
  | "tiktok"
  | "youtube"
  | "x"
  | "pinterest"
  | "linkedin";

type Connection = {
  id: string;
  provider: Provider;
  providerAccountId: string | null;
  displayName: string | null;
  scopes: string[];
  status: string;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const PROVIDERS: {
  id: Provider;
  name: string;
  description: string;
}[] = [
  { id: "facebook", name: "Facebook", description: "Connect a Facebook Page for publishing workflows." },
  { id: "instagram", name: "Instagram", description: "Connect an eligible Instagram professional account." },
  { id: "tiktok", name: "TikTok", description: "Prepare your account for TikTok video publishing." },
  { id: "youtube", name: "YouTube", description: "Connect your channel for YouTube publishing." },
  { id: "x", name: "X", description: "Connect your X account for social updates." },
  { id: "pinterest", name: "Pinterest", description: "Connect your Pinterest account and boards." },
  { id: "linkedin", name: "LinkedIn", description: "Connect your LinkedIn profile for sharing." },
];

export default function SocialConnectionsClient({
  displayName,
  isAdmin,
}: {
  displayName: string;
  isAdmin: boolean;
}) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [busyConnection, setBusyConnection] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/social/connections", {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.error ||
          (response.status === 500
            ? "Connections are not available yet. The Social Hub database migration may still need approval and application."
            : `Could not load connections (${response.status}).`)
        );
      }
      setConnections(Array.isArray(data.connections) ? data.connections : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load social connections.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function connect(provider: Provider) {
    setBusyProvider(provider);
    setMessage("");
    setError("");
    window.location.assign(`/api/social/connections/${provider}/connect`);
  }

  async function disconnect(connection: Connection) {
    if (!window.confirm(`Disconnect ${connection.displayName || connection.provider} from Viewers Tube?`)) {
      return;
    }

    setBusyConnection(connection.id);
    setMessage("");
    setError("");
    try {
      const response = await fetch(
        `/api/social/connections/${encodeURIComponent(connection.id)}`,
        { method: "DELETE", cache: "no-store" }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not disconnect account.");
      setMessage(`${connection.displayName || connection.provider} disconnected.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect account.");
    } finally {
      setBusyConnection(null);
    }
  }

  const connectedFor = (provider: Provider) =>
    connections.filter((connection) => connection.provider === provider);

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl space-y-6 px-4 py-7 text-white sm:px-6">
      <header className="space-y-3">
        <Link href="/studio" className="inline-flex text-sm font-medium text-cyan-300 hover:underline">
          ← Back to Creator Studio
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.25em] text-cyan-300">
              VIEWERS TUBE · SOCIAL HUB
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight">Social Connections</h1>
            <p className="mt-2 text-sm text-slate-300">
              Welcome, {displayName}. Connect and manage your social publishing accounts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "↻ Refresh"}
          </button>
        </div>
      </header>

      {isAdmin && (
        <p className="rounded-xl border border-violet-300/20 bg-violet-300/[0.06] p-3 text-sm text-violet-100">
          Admin access: connections shown here belong to your signed-in account, not all creators.
        </p>
      )}

      {message && (
        <div role="status" className="rounded-xl border border-emerald-300/25 bg-emerald-300/[0.07] p-3 text-sm text-emerald-100">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-amber-300/25 bg-amber-300/[0.07] p-3 text-sm text-amber-100">
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-[#14263b]/90 to-[#111326]/90 p-5">
        <h2 className="text-lg font-bold">Your publishing workspace</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Each platform connection is private to your account. Provider credentials and approved
          permissions are required before authorization can complete. Connecting an account does
          not by itself publish any content.
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
          <span>{PROVIDERS.length} supported platforms</span>
          <span>{connections.length} saved connections</span>
          <span>Encrypted token storage foundation</span>
        </div>
      </section>

      <section aria-label="Social platforms" className="grid gap-4 md:grid-cols-2">
        {PROVIDERS.map((provider) => {
          const items = connectedFor(provider.id);
          return (
            <article
              key={provider.id}
              className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#111d30]/95 to-[#101323]/95 p-5 shadow-lg"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{provider.name}</h2>
                  <p className="mt-1 text-sm leading-5 text-slate-400">{provider.description}</p>
                </div>
                <span className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-xs text-slate-300">
                  {items.length ? `${items.length} connection${items.length === 1 ? "" : "s"}` : "Not connected"}
                </span>
              </div>

              {items.length > 0 && (
                <div className="mt-4 space-y-3">
                  {items.map((connection) => (
                    <div key={connection.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {connection.displayName || connection.providerAccountId || provider.name}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            Status: {connection.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void disconnect(connection)}
                          disabled={busyConnection === connection.id}
                          className="rounded-lg border border-rose-300/25 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-300/10 disabled:opacity-50"
                        >
                          {busyConnection === connection.id ? "Disconnecting…" : "Disconnect"}
                        </button>
                      </div>
                      {connection.scopes?.length > 0 && (
                        <p className="mt-2 break-words text-xs text-slate-500">
                          Permissions: {connection.scopes.join(", ")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => connect(provider.id)}
                disabled={Boolean(busyProvider) || loading}
                className="mt-4 w-full rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-3 text-sm font-bold text-cyan-100 transition hover:bg-cyan-300/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyProvider === provider.id ? "Opening authorization…" : items.length ? `Add another ${provider.name} account` : `Connect ${provider.name}`}
              </button>
            </article>
          );
        })}
      </section>

      <footer className="rounded-xl border border-white/10 p-4 text-xs leading-5 text-slate-400">
        OAuth connections are being prepared. Provider app credentials, redirect URI registration,
        platform approval and the database migration must be completed before live connections
        can be verified. No automatic publishing is enabled by this page.
      </footer>
    </main>
  );
}
