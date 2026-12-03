"use client";

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { Room, RoomEvent } from "livekit-client";

type LiveData = { stream?: { title: string; channelName: string }; playbackUrl?: string; error?: string };
type LiveKitCredentials = { url?: string; token?: string; stream?: { title: string; channelName: string }; error?: string };

export function NativeLivePlayer({ streamId }: { streamId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<LiveData | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"loading" | "livekit" | "hls">("loading");

  useEffect(() => {
    const controller = new AbortController(); let active = true; let room: Room | null = null;
    async function start() {
      try {
        const tokenResponse = await fetch(`/api/live/${encodeURIComponent(streamId)}/livekit-token`, { method: "POST", cache: "no-store", signal: controller.signal });
        const credentials = await tokenResponse.json() as LiveKitCredentials;
        if (tokenResponse.ok && credentials.url && credentials.token) {
          room = new Room({ adaptiveStream: true, dynacast: true });
          room.on(RoomEvent.TrackSubscribed, (track) => {
            if (!active || !remoteRef.current) return;
            const element = track.attach(); element.style.width = "100%"; element.style.height = "100%"; element.style.objectFit = "contain";
            remoteRef.current.appendChild(element);
          });
          room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
          room.on(RoomEvent.Disconnected, () => { if (active) setError("Live connection ended. Refresh to reconnect."); });
          await room.connect(credentials.url, credentials.token);
          if (!active) { await room.disconnect(); return; }
          setData({ stream: credentials.stream }); setMode("livekit"); return;
        }
        const metadataResponse = await fetch(`/api/live/${encodeURIComponent(streamId)}`, { cache: "no-store", signal: controller.signal });
        const result = await metadataResponse.json() as LiveData;
        if (!metadataResponse.ok) throw new Error(result.error || credentials.error || "Live playback is unavailable.");
        if (!result.playbackUrl?.startsWith("https://")) throw new Error("The live playback address is not valid.");
        if (active) { setData(result); setMode("hls"); }
      } catch (cause) { if (active && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load live playback."); }
    }
    void start();
    return () => { active = false; controller.abort(); void room?.disconnect(); };
  }, [streamId]);

  useEffect(() => {
    const video = videoRef.current; const source = mode === "hls" ? data?.playbackUrl : undefined;
    if (!video || !source) return;
    let hls: Hls | null = null; let active = true;
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 15, maxMaxBufferLength: 30, backBufferLength: 15 });
      hls.on(Hls.Events.ERROR, (_event, detail) => { if (active && detail.fatal) setError("The live stream could not be played. It may have ended or the media server may be unreachable."); });
      hls.loadSource(source); hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) { video.src = source; video.load(); }
    else setError("This browser does not support HLS playback.");
    return () => { active = false; hls?.destroy(); video.pause(); video.removeAttribute("src"); video.load(); };
  }, [data?.playbackUrl, mode]);

  return <div>{error ? <p role="alert" style={{ marginTop: 24, color: "#ffb5b5" }}>{error}</p> : mode === "loading" ? <p role="status" style={{ marginTop: 24, color: "#aab2c5" }}>Connecting to live broadcast…</p> : null}<div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 14, overflow: "hidden" }}>
    <div ref={remoteRef} className="h-full w-full flex items-center justify-center" style={{ display: mode === "livekit" ? "flex" : "none" }} /><video ref={videoRef} controls playsInline preload="none" className="h-full w-full object-contain" style={{ display: mode === "hls" ? "block" : "none" }} aria-label={`Live broadcast: ${data?.stream?.title || "VIEWERS TUBE Live"}`} />
  </div><p style={{ color: "#aab2c5", marginTop: 12 }}>LIVE · {data?.stream?.channelName || "VIEWERS TUBE creator"}</p></div>;
}
