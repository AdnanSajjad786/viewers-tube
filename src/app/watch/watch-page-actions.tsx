"use client";

import { useState } from "react";

export function WatchPageActions({
  title,
  shareUrl,
}: {
  title: string;
  shareUrl: string;
}) {
  const [message, setMessage] = useState("");

  async function share() {
    const url = new URL(shareUrl, window.location.origin).toString();

    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        setMessage("Share opened.");
      } else {
        await navigator.clipboard.writeText(url);
        setMessage("Video link copied.");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;

      try {
        await navigator.clipboard.writeText(url);
        setMessage("Video link copied.");
      } catch {
        setMessage("Sharing is unavailable in this browser.");
      }
    }
  }

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 10, margin: "4px 0 8px" }}>
      <button
        type="button"
        onClick={share}
        style={{
          background: "#263b59",
          color: "#fff",
          border: "1px solid #425b77",
          borderRadius: 999,
          padding: "8px 14px",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        Share video
      </button>
      {message && (
        <span role="status" style={{ color: "#aab2c5", fontSize: 12 }}>
          {message}
        </span>
      )}
    </div>
  );
}
