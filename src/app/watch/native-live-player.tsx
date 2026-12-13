"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Hls from "hls.js";
import { Room, RoomEvent } from "livekit-client";

type LiveData = { stream?: { title: string; channelName: string }; playbackUrl?: string; error?: string };
type LiveKitCredentials = { url?: string; token?: string; canPublish?: boolean; canChat?: boolean; stream?: { title: string; channelName: string }; error?: string };

export function NativeLivePlayer({ streamId }: { streamId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLDivElement>(null);
  const localRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const [data, setData] = useState<LiveData | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"loading" | "livekit" | "hls">("loading");
  const [canPublish, setCanPublish] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [canChat, setCanChat] = useState(false);
  const [chatText, setChatText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; name: string; text: string }>>([]);
  const lastChatAt = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let room: Room | null = null;

    async function start() {
      try {
        const tokenResponse = await fetch(`/api/live/${encodeURIComponent(streamId)}/livekit-token`, { method: "POST", cache: "no-store", signal: controller.signal });
        const credentials = await tokenResponse.json() as LiveKitCredentials;
        if (tokenResponse.ok && credentials.url && credentials.token) {
          room = new Room({ adaptiveStream: true, dynacast: true });
          roomRef.current = room;
          room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
            if (!active || topic !== "viewers-tube-chat") return;
            try {
              const message = JSON.parse(new TextDecoder().decode(payload));
              if (typeof message.text !== "string" || !message.text.trim() || message.text.length > 300) return;
              setChatMessages((current) => [...current, {
                id: typeof message.id === "string" ? message.id : `${Date.now()}-${Math.random()}`,
                name: (participant?.name || participant?.identity || "Family member").slice(0, 80),
                text: message.text,
              }].slice(-50));
            } catch {
              // Ignore malformed room data.
            }
          });
          room.on(RoomEvent.TrackSubscribed, (track) => {
            if (!active || !remoteRef.current) return;
            const element = track.attach();
            element.style.width = "100%";
            element.style.height = "100%";
            element.style.objectFit = "contain";
            remoteRef.current.appendChild(element);
          });
          room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
          room.on(RoomEvent.Disconnected, () => {
            if (active) {
              setError("Live connection ended. Refresh to reconnect.");
              setCameraOn(false);
              setMicrophoneOn(false);
              setCanChat(false);
            }
          });
          await room.connect(credentials.url, credentials.token);
          if (!active) { await room.disconnect(); return; }
          setCanPublish(credentials.canPublish === true);
          setCanChat(credentials.canChat === true);
          setData({ stream: credentials.stream });
          setMode("livekit");
          return;
        }
        const metadataResponse = await fetch(`/api/live/${encodeURIComponent(streamId)}`, { cache: "no-store", signal: controller.signal });
        const result = await metadataResponse.json() as LiveData;
        if (!metadataResponse.ok) throw new Error(result.error || credentials.error || "Live playback is unavailable.");
        if (!result.playbackUrl?.startsWith("https://")) throw new Error("The live playback address is not valid.");
        if (active) { setData(result); setMode("hls"); }
      } catch (cause) {
        if (active && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load live playback.");
      }
    }

    void start();
    return () => {
      active = false;
      controller.abort();
      roomRef.current = null;
      void room?.disconnect();
      localRef.current?.replaceChildren();
      remoteRef.current?.replaceChildren();
    };
  }, [streamId]);

  useEffect(() => {
    const video = videoRef.current;
    const source = mode === "hls" ? data?.playbackUrl : undefined;
    if (!video || !source) return;
    let hls: Hls | null = null;
    let active = true;
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 15, maxMaxBufferLength: 30, backBufferLength: 15 });
      hls.on(Hls.Events.ERROR, (_event, detail) => {
        if (active && detail.fatal) setError("The live stream could not be played. It may have ended or the media server may be unreachable.");
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = source;
      video.load();
    } else setError("This browser does not support HLS playback.");
    return () => {
      active = false;
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [data?.playbackUrl, mode]);

  async function sendChatMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const room = roomRef.current;
    const text = chatText.trim();
    if (!room || !canChat || !text || text.length > 300 || chatBusy || Date.now() - lastChatAt.current < 1000) return;
    setChatBusy(true);
    try {
      const message = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        text,
      };
      await room.localParticipant.publishData(
        new TextEncoder().encode(JSON.stringify(message)),
        { reliable: true, topic: "viewers-tube-chat" },
      );
      lastChatAt.current = Date.now();
      setChatMessages((current) => [...current, { ...message, name: "You" }].slice(-50));
      setChatText("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send chat message.");
    } finally {
      setChatBusy(false);
    }
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room || !canPublish || mediaBusy) return;
    setMediaBusy(true);
    setError("");
    try {
      await room.localParticipant.setCameraEnabled(!cameraOn);
      setCameraOn(!cameraOn);
      localRef.current?.replaceChildren();
      if (!cameraOn && localRef.current) {
        for (const publication of room.localParticipant.videoTrackPublications.values()) {
          if (publication.track) {
            const element = publication.track.attach();
            element.style.width = "100%";
            element.style.height = "100%";
            element.style.objectFit = "cover";
            localRef.current.appendChild(element);
          }
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change camera state. Check browser permissions.");
    } finally {
      setMediaBusy(false);
    }
  }

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room || !canPublish || mediaBusy) return;
    setMediaBusy(true);
    setError("");
    try {
      await room.localParticipant.setMicrophoneEnabled(!microphoneOn);
      setMicrophoneOn(!microphoneOn);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change microphone state. Check browser permissions.");
    } finally {
      setMediaBusy(false);
    }
  }

  return <div>
    {error ? <p role="alert" style={{ marginTop: 24, color: "#ffb5b5" }}>{error}</p> : mode === "loading" ? <p role="status" style={{ marginTop: 24, color: "#aab2c5" }}>Connecting to live broadcast…</p> : null}
    <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 14, overflow: "hidden" }}>
      <div ref={remoteRef} className="h-full w-full flex items-center justify-center" style={{ display: mode === "livekit" ? "flex" : "none" }} />
      <video ref={videoRef} controls playsInline preload="none" className="h-full w-full object-contain" style={{ display: mode === "hls" ? "block" : "none" }} aria-label={`Live broadcast: ${data?.stream?.title || "VIEWERS TUBE Live"}`} />
      {cameraOn ? <div ref={localRef} aria-label="Your camera preview" style={{ position: "absolute", right: 12, bottom: 12, width: "25%", aspectRatio: "4 / 3", overflow: "hidden", borderRadius: 8, background: "#222" }} /> : <div ref={localRef} style={{ display: "none" }} />}
    </div>
    {mode === "livekit" && canPublish ? <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
      <button type="button" disabled={mediaBusy} onClick={() => void toggleCamera()} style={{ padding: "10px 16px", borderRadius: 8, background: cameraOn ? "#2563eb" : "#303746", color: "white", opacity: mediaBusy ? 0.6 : 1 }}>
        {cameraOn ? "Turn camera off" : "Turn camera on"}
      </button>
      <button type="button" disabled={mediaBusy} onClick={() => void toggleMicrophone()} style={{ padding: "10px 16px", borderRadius: 8, background: microphoneOn ? "#2563eb" : "#303746", color: "white", opacity: mediaBusy ? 0.6 : 1 }}>
        {microphoneOn ? "Mute microphone" : "Unmute microphone"}
      </button>
    </div> : null}
    {mode === "livekit" && canChat ? (
      <section aria-label="Private family live chat" style={{ marginTop: 18, padding: 14, borderRadius: 10, background: "#111827", color: "#f5f7fb" }}>
        <h3 style={{ fontWeight: 600, marginBottom: 8 }}>Family live chat</h3>
        <div aria-live="polite" style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 7, marginBottom: 10 }}>
          {chatMessages.length ? chatMessages.map((message) => (
            <p key={message.id} style={{ fontSize: 13, overflowWrap: "anywhere" }}><strong>{message.name}: </strong>{message.text}</p>
          )) : <p style={{ color: "#9ca3af", fontSize: 12 }}>Messages appear here while family members are connected. Chat is not saved.</p>}
        </div>
        <form onSubmit={(event) => void sendChatMessage(event)} style={{ display: "flex", gap: 8 }}>
          <input
            aria-label="Family chat message"
            value={chatText}
            onChange={(event) => setChatText(event.target.value.slice(0, 300))}
            maxLength={300}
            placeholder="Write a family message…"
            style={{ flex: 1, minWidth: 0, padding: 9, borderRadius: 7, color: "#111827" }}
          />
          <button type="submit" disabled={chatBusy || !chatText.trim()} style={{ padding: "8px 13px", borderRadius: 7, background: "#67e8f9", color: "#0f172a", opacity: chatBusy || !chatText.trim() ? 0.5 : 1 }}>Send</button>
        </form>
        <p style={{ color: "#9ca3af", fontSize: 11, marginTop: 7 }}>Private-stream participants only · Temporary messages · 300-character limit</p>
      </section>
    ) : null}
    <p style={{ color: "#aab2c5", marginTop: 12 }}>LIVE · {data?.stream?.channelName || "VIEWERS TUBE creator"}</p>
  </div>;
}
