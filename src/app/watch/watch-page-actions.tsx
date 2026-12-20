"use client";

import { useState } from "react";
import Link from "next/link";

type Connection = {
  id: string;
  provider: string;
  displayName: string | null;
  status: string;
};

const PROVIDERS = [
  { id: "facebook", name: "Facebook" },
  { id: "instagram", name: "Instagram" },
  { id: "tiktok", name: "TikTok" },
  { id: "youtube", name: "YouTube" },
  { id: "x", name: "X" },
  { id: "pinterest", name: "Pinterest" },
  { id: "linkedin", name: "LinkedIn" },
] as const;

function absoluteUrl(value: string) {
  return new URL(value, window.location.origin).toString();
}

function shareTarget(provider: string, url: string, title: string) {
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);

  switch (provider) {
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    case "x":
      return `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`;
    case "linkedin":
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
    case "pinterest":
      return `https://www.pinterest.com/pin/create/button/?url=${encodedUrl}&description=${encodedTitle}`;
    case "whatsapp":
      return `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`;
    case "telegram":
      return `https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`;
    case "reddit":
      return `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`;
    default:
      return "";
  }
}

export function WatchPageActions({
  title,
  shareUrl,
  videoId,
}: {
  title: string;
  shareUrl: string;
  videoId?: string;
}) {
  const [message, setMessage] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(false);
  const [connectionsLoaded, setConnectionsLoaded] = useState(false);
  const [busyProvider, setBusyProvider] = useState("");
  const [error, setError] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(absoluteUrl(shareUrl));
      setMessage("Video link copied.");
    } catch {
      setMessage("Clipboard is unavailable. Copy the video URL from your browser.");
    }
  }

  async function shareNative() {
    const url = absoluteUrl(shareUrl);
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        setMessage("Share opened.");
      } else {
        await copyLink();
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      await copyLink();
    }
  }

  async function openPanel() {
    setExpanded((value) => !value);
    if (connectionsLoaded || loading) return;

    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/social/connections", {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setConnections(Array.isArray(data.connections) ? data.connections : []);
      } else if (response.status !== 401 && response.status !== 403) {
        setError(data.error || "Connected accounts are temporarily unavailable.");
      }
      setConnectionsLoaded(true);
    } catch {
      setError("Could not load connected social accounts.");
    } finally {
      setLoading(false);
    }
  }

  async function preparePublish(provider: string, connectionId: string) {
    if (!videoId) {
      setError("Only a Viewers Tube video can be added to the publishing queue.");
      return;
    }

    setBusyProvider(provider);
    setError("");
    setMessage("");

    try {
      const destinationResponse = await fetch(
        `/api/social/destinations?connectionId=${encodeURIComponent(connectionId)}`,
        { cache: "no-store", headers: { accept: "application/json" } }
      );
      const destinationData = await destinationResponse.json().catch(() => ({}));

      if (!destinationResponse.ok) {
        throw new Error(destinationData.error || "Could not retrieve publishing destinations.");
      }

      const destinations = Array.isArray(destinationData.destinations)
        ? destinationData.destinations.filter((item: unknown) =>
            Boolean(item) && typeof item === "object" &&
            typeof (item as { id?: unknown }).id === "string" &&
            typeof (item as { type?: unknown }).type === "string")
        : [];

      if (!destinations.length) {
        throw new Error("No eligible publishing destination was found for this account.");
      }

      const choices = destinations.map((item: { id: string; name?: string; type: string }, index: number) =>
        `${index + 1}. ${item.name || item.id} (${item.type})`
      ).join("\\n");

      const selection = window.prompt(
        `Choose the destination number for ${provider}:\\n\\n${choices}\\n\\nEnter a number:`,
        "1"
      );

      if (selection === null) return;
      const selectedIndex = Number(selection) - 1;
      if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= destinations.length) {
        throw new Error("Invalid destination selection.");
      }

      const destination = destinations[selectedIndex];
      const consentGiven = provider === "tiktok"
        ? window.confirm(
            "I confirm that I want Viewers Tube to submit this video to my TikTok account. I understand TikTok may apply account, privacy and app-review restrictions."
          )
        : false;

      if (provider === "tiktok" && !consentGiven) return;

      const response = await fetch("/api/social/publish-jobs", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          videoId,
          provider,
          connectionId,
          destinationId: destination.id,
          destinationType: destination.type,
          consentGiven,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Could not prepare publishing job (${response.status}).`);
      }

      setMessage(
        `${provider} job queued for ${destination.name || destination.id}. Queueing is not confirmation of publication.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to prepare publishing job.");
    } finally {
      setBusyProvider("");
    }
  }

  const connected = (provider: string) =>
    connections.filter((item) => item.provider === provider && item.status === "connected");

  return (
    <div style={{ display: "grid", gap: 10, justifyItems: "start", margin: "4px 0 12px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <button
          type="button"
          onClick={() => void shareNative()}
          style={{
            background: "#263b59", color: "#fff", border: "1px solid #425b77",
            borderRadius: 999, padding: "9px 16px", fontSize: 13,
            fontWeight: 700, cursor: "pointer",
          }}
        >
          Share video
        </button>
        <button
          type="button"
          onClick={() => void copyLink()}
          style={{
            background: "transparent", color: "#cbd5e1", border: "1px solid #526078",
            borderRadius: 999, padding: "8px 13px", fontSize: 12, cursor: "pointer",
          }}
        >
          Copy link
        </button>
        <button
          type="button"
          onClick={() => void openPanel()}
          aria-expanded={expanded}
          style={{
            background: "#12364a", color: "#b9efff", border: "1px solid #28617b",
            borderRadius: 999, padding: "8px 13px", fontSize: 12,
            fontWeight: 700, cursor: "pointer",
          }}
        >
          {expanded ? "Close social sharing" : "Share to social media"}
        </button>
        {message && <span role="status" style={{ color: "#9ee7c0", fontSize: 12 }}>{message}</span>}
      </div>

      {expanded && (
        <section
          aria-label="Social sharing and publishing"
          style={{
            width: "min(100%, 620px)", padding: 16, borderRadius: 16,
            border: "1px solid #33465f", background: "#101c2d",
            color: "#e5edf8", display: "grid", gap: 12,
          }}
        >
          <div>
            <strong style={{ fontSize: 15 }}>Share this video</strong>
            <p style={{ color: "#9caec4", fontSize: 12, marginTop: 5 }}>
              Open a platform's sharing page, or prepare a publishing job using one of your connected accounts.
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {["facebook", "x", "linkedin", "pinterest", "whatsapp", "telegram", "reddit"].map((provider) => (
              <a
                key={provider}
                href={shareTarget(provider, absoluteUrl(shareUrl), title)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: "#d5efff", background: "#1b3048", border: "1px solid #3a526d",
                  borderRadius: 10, padding: "9px 12px", fontSize: 12,
                  fontWeight: 600, textDecoration: "none",
                }}
              >
                {provider === "x" ? "Share on X" : `Share on ${provider[0].toUpperCase()}${provider.slice(1)}`}
              </a>
            ))}
          </div>

          <div style={{ borderTop: "1px solid #293b51", paddingTop: 12 }}>
            <strong style={{ fontSize: 13 }}>Your connected publishing accounts</strong>
            {loading && <p style={{ color: "#a8b6c8", fontSize: 12 }}>Loading connections…</p>}
            {error && <p role="alert" style={{ color: "#ffb6a9", fontSize: 12 }}>{error}</p>}

            {!loading && connectionsLoaded && connections.length === 0 && (
              <p style={{ color: "#a8b6c8", fontSize: 12, marginTop: 7 }}>
                No connected accounts were returned. Creator access and provider setup may be required.
              </p>
            )}

            <div style={{ display: "grid", gap: 9, marginTop: 9 }}>
              {PROVIDERS.map((provider) => {
                const accounts = connected(provider.id);
                return (
                  <div key={provider.id} style={{
                    display: "flex", flexWrap: "wrap", alignItems: "center",
                    justifyContent: "space-between", gap: 8,
                    border: "1px solid #293b51", borderRadius: 10, padding: 10,
                  }}>
                    <div>
                      <strong style={{ fontSize: 12 }}>{provider.name}</strong>
                      <p style={{ color: "#9caec4", fontSize: 11, marginTop: 3 }}>
                        {accounts.length
                          ? accounts.map((account) => account.displayName || "Connected account").join(", ")
                          : "No connected account"}
                      </p>
                    </div>
                    {accounts.length > 0 && videoId && (
                      <button
                        type="button"
                        disabled={Boolean(busyProvider)}
                        onClick={() => void preparePublish(provider.id, accounts[0].id)}
                        style={{
                          background: "#164b40", color: "#c4f5df", border: "1px solid #327a65",
                          borderRadius: 9, padding: "8px 10px", fontSize: 11,
                          fontWeight: 700, cursor: "pointer",
                        }}
                      >
                        {busyProvider === provider.id ? "Preparing…" : "Prepare publishing job"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <Link
            href="/studio/social"
            style={{ color: "#83d9ff", fontSize: 12, textDecoration: "underline" }}
          >
            Manage social connections
          </Link>
          <p style={{ color: "#8194aa", fontSize: 11, lineHeight: 1.5 }}>
            A prepared job is not a published post. Provider-specific publishing APIs, permissions,
            credentials and an active publishing worker are still required.
          </p>
        </section>
      )}
    </div>
  );
}
