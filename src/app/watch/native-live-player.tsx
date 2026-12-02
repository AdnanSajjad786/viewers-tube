"use client";

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

type LiveData = {
  stream?: { title: string; channelName: string };
  playbackUrl?: string;
  error?: string;
};

export function NativeLivePlayer({ streamId }: { streamId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [data, setData] = useState<LiveData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/live/${encodeURIComponent(streamId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json() as LiveData;
        if (!response.ok) throw new Error(result.error || "Live playback is unavailable.");
        if (!result.playbackUrl?.startsWith("https://")) {
          throw new Error("The live playback address is not valid.");
        }
        setData(result);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load live playback.");
        }
      });
    return () => controller.abort();
  }, [streamId]);

  useEffect(() => {
    const video = videoRef.current;
    const source = data?.playbackUrl;
    if (!video || !source) return;

    let hls: Hls | null = null;
    let active = true;
    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 15,
        maxMaxBufferLength: 30,
        backBufferLength: 15,
      });
      hls.on(Hls.Events.ERROR, (_event, detail) => {
        if (active && detail.fatal) {
          setError("The live stream could not be played. It may have ended or the media server may be unreachable.");
        }
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = source;
      video.load();
    } else {
      setError("This browser does not support HLS playback.");
    }

    return () => {
      active = false;
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [data?.playbackUrl]);

  if (error) {
    return <p role="alert" style={{ marginTop: 24, color: "#ffb5b5" }}>{error}</p>;
  }
  if (!data?.playbackUrl) {
    return <p role="status" style={{ marginTop: 24, color: "#aab2c5" }}>Loading live broadcast…</p>;
  }

  return (
    <div>
      <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 14, overflow: "hidden" }}>
        <video
          ref={videoRef}
          controls
          playsInline
          preload="none"
          className="h-full w-full object-contain"
          aria-label={`Live broadcast: ${data.stream?.title || "VIEWERS TUBE Live"}`}
        />
      </div>
      <p style={{ color: "#aab2c5", marginTop: 12 }}>
        LIVE · {data.stream?.channelName || "VIEWERS TUBE creator"}
      </p>
    </div>
  );
}
