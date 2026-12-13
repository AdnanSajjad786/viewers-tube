"use client";

import { useEffect, useState } from "react";

export function FamilyLiveInvite({
  token,
  streamId,
}: {
  token: string;
  streamId: string;
}) {
  const [message, setMessage] = useState("Checking your family invitation…");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function acceptInvitation() {
      try {
        const response = await fetch("/api/live/invites/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: controller.signal,
          body: JSON.stringify({ token }),
        });

        if (response.status === 401) {
          const returnTo = window.location.pathname + window.location.search;
          window.location.assign(`/login?callbackURL=${encodeURIComponent(returnTo)}`);
          return;
        }

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(result.error || "Could not accept this invitation.");
        }

        if (result.accepted !== true || result.streamId !== streamId) {
          throw new Error("The invitation response did not match this stream.");
        }

        if (active) {
          setMessage("Invitation accepted. Opening the private live stream…");
          window.location.replace(
            `/watch?provider=viewers_tube_live&id=${encodeURIComponent(streamId)}`
          );
        }
      } catch (error) {
        if (active && !controller.signal.aborted) {
          setMessage(error instanceof Error ? error.message : "Invitation acceptance failed.");
        }
      }
    }

    void acceptInvitation();

    return () => {
      active = false;
      controller.abort();
    };
  }, [token, streamId]);

  return (
    <section
      style={{
        padding: 24,
        borderRadius: 14,
        background: "#151c2b",
        color: "#f5f7fb",
      }}
    >
      <h2 style={{ fontSize: 22, marginBottom: 12 }}>Family live invitation</h2>
      <p role="status" aria-live="polite" style={{ color: "#c4cce0", lineHeight: 1.6 }}>
        {message}
      </p>
      <p style={{ color: "#929db5", fontSize: 13, marginTop: 14 }}>
        Sign in with the invited account first. Email-restricted invitations require
        the matching verified email address.
      </p>
    </section>
  );
}
