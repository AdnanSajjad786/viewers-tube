"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Hls from "hls.js";

type SubtitleTrack = {
  id: string;
  languageCode: string;
  languageName: string;
  label: string;
  format: string;
  content: string;
  isDefault: boolean;
};

type Chapter = {
  id: string;
  title: string;
  startMs: number;
  position: number;
};

type VideoElement = {
  id: string;
  type: "CARD" | "END_SCREEN_VIDEO" | "END_SCREEN_LINK";
  title: string;
  targetVideoId: string | null;
  targetUrl: string | null;
  startMs: number;
  durationMs: number;
  position: number;
};

type CaptionCue = { start: number; end: number; text: string };

function parseCaptionCues(content: string): CaptionCue[] {
  return content.replace(/^\uFEFF/, "").replace(/\r/g, "")
    .split(/\n\s*\n/)
    .flatMap(block => {
      const lines = block.split("\n").map(line => line.trim()).filter(Boolean);
      const index = lines.findIndex(line => line.includes("-->"));
      if (index < 0) return [];
      const timing = lines[index].match(
        /((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{1,3})/
      );
      if (!timing) return [];
      const toSeconds = (value: string) => {
        const parts = value.replace(",", ".").split(":");
        const seconds = Number(parts.pop());
        const minutes = Number(parts.pop());
        const hours = Number(parts.pop() || 0);
        return hours * 3600 + minutes * 60 + seconds;
      };
      const start = toSeconds(timing[1]);
      const end = toSeconds(timing[2]);
      const text = lines.slice(index + 1).join(" ").replace(/<[^>]*>/g, "").trim();
      return text && end > start ? [{ start, end, text }] : [];
    })
    .sort((a, b) => a.start - b.start);
}

type AudioGraph = {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  bass: BiquadFilterNode;
  treble: BiquadFilterNode;
  panner: StereoPannerNode;
  analyser: AnalyserNode;
  gain: GainNode;
};

type ExtendedWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export function NativeVideoPlayer({ videoId, autoplay = false }: { videoId: string; autoplay?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const controlsHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const frameRef = useRef<number | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastHistorySaveAt = useRef(0);

  const saveWatchHistory = useCallback(() => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.currentTime)) return;
    lastHistorySaveAt.current = Date.now();
    void fetch("/api/watch-history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      keepalive: true,
      body: JSON.stringify({
        videoId,
        progressSeconds: Math.max(0, Math.floor(video.currentTime)),
        durationSeconds: Number.isFinite(video.duration)
          ? Math.max(0, Math.floor(video.duration))
          : null,
      }),
    }).catch((error) => console.error("Watch history update failed:", error));
  }, [videoId]);

  const [playback, setPlayback] = useState<{
    videoId: string;
    url: string;
    hlsUrl: string;
  } | null>(null);
  const [playbackError, setPlaybackError] = useState<{
    videoId: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("viewers-tube:native-player-active", {
      detail: { videoId }
    }));
  }, [videoId]);

  const url = playback?.videoId === videoId ? playback.url : "";
  const hlsUrl = playback?.videoId === videoId ? playback.hlsUrl : "";
  const error = playbackError?.videoId === videoId
    ? playbackError.message
    : "";

  // Record real playback time in short, bounded increments.
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const sessionKey = (() => {
      const key = `vt-${videoId}-${Math.random().toString(36).slice(2)}-${Date.now()}`;
      return key.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 90);
    })();
    let last = 0;
    let pending = 0;
    let lastSent = Date.now();

    const flush = () => {
      const seconds = Math.min(30, Math.floor(pending));
      if (seconds < 1) return;
      pending -= seconds;
      lastSent = Date.now();
      void fetch("/api/video-playback-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        keepalive: true,
        body: JSON.stringify({ videoId, sessionKey, watchedSeconds: seconds }),
      }).catch(() => {});
    };
    const onPlaying = () => { last = element.currentTime; };
    const onTime = () => {
      if (!element.paused && !element.seeking && Number.isFinite(element.currentTime)) {
        const delta = element.currentTime - last;
        if (delta > 0 && delta <= 3) pending += delta;
        last = element.currentTime;
        if (pending >= 15 || Date.now() - lastSent >= 20000) flush();
      }
    };
    const onPause = () => { flush(); };
    element.addEventListener("playing", onPlaying);
    element.addEventListener("timeupdate", onTime);
    element.addEventListener("pause", onPause);
    element.addEventListener("ended", onPause);
    return () => {
      flush();
      element.removeEventListener("playing", onPlaying);
      element.removeEventListener("timeupdate", onTime);
      element.removeEventListener("pause", onPause);
      element.removeEventListener("ended", onPause);
    };
  }, [videoId, url]);

  const [qualityLevels, setQualityLevels] = useState<number[]>([]);
  const [quality, setQuality] = useState("auto");
  const [playbackRate, setPlaybackRate] = useState(1);
  const [theater, setTheater] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(document.fullscreenElement === playerContainerRef.current);
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    syncFullscreen();
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [bass, setBass] = useState(0);
  const [treble, setTreble] = useState(0);
  const [boost, setBoost] = useState(100);
  const [speaker, setSpeaker] = useState<"both" | "left" | "right">("both");
  const [balance, setBalance] = useState(0);
  const [visualizer, setVisualizer] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [videoElements, setVideoElements] = useState<VideoElement[]>([]);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [selectedSubtitleId, setSelectedSubtitleId] = useState("");
  const [activeCaption, setActiveCaption] = useState("");
  const selectedSubtitle = subtitleTracks.find(track => track.id === selectedSubtitleId);
  const captionCues = selectedSubtitle ? parseCaptionCues(selectedSubtitle.content) : [];

  const scheduleControlsHide = (delay = 2500) => {
    if (controlsHideTimer.current) clearTimeout(controlsHideTimer.current);
    controlsHideTimer.current = setTimeout(() => {
      const video = videoRef.current;
      const player = playerContainerRef.current;
      const hasFocusedControl = !!player?.contains(document.activeElement);
      if (video && !video.paused && !hasFocusedControl) {
        setControlsVisible(false);
      }
    }, delay);
  };

  const showPlayerControls = () => {
    setControlsVisible(true);
    if (controlsHideTimer.current) clearTimeout(controlsHideTimer.current);
    if (videoRef.current && !videoRef.current.paused) {
      scheduleControlsHide(2500);
    }
  };

  const toggleFullscreen = async () => {
    const player = playerContainerRef.current;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (player?.requestFullscreen) {
      await player.requestFullscreen();
    }
  };


  // Commands from the public AI assistant control this native player only.
  useEffect(() => {
    const handleAssistantPlayerCommand = (event: Event) => {
      const detail = (event as CustomEvent<{
        command?: string;
        response?: string;
        resolve?: (message: string) => void;
      }>).detail;
      const respond = (message: string) => {
        if (detail) {
          detail.response = message;
          detail.resolve?.(message);
        }
      };
      const video = videoRef.current;
      if (!video || !url) {
        respond("No active, loaded Viewers Tube native video player is available. Open a native video first.");
        return;
      }

      switch (detail?.command) {
        case "play":
          void video.play()
            .then(() => respond("Playback started on the current native video."))
            .catch(() => respond("The browser blocked playback. Press the player’s Play button to start the video."));
          break;
        case "pause":
          video.pause();
          respond("Playback paused.");
          break;
        case "seek-forward":
          video.currentTime = Math.min(
            Number.isFinite(video.duration) ? video.duration : video.currentTime + 10,
            video.currentTime + 10
          );
          setCurrentTime(video.currentTime);
          respond("Skipped forward 10 seconds.");
          break;
        case "seek-back":
          video.currentTime = Math.max(0, video.currentTime - 10);
          setCurrentTime(video.currentTime);
          respond("Rewound 10 seconds.");
          break;
        case "volume-up": {
          const next = Math.min(1, video.volume + 0.1);
          video.volume = next;
          video.muted = false;
          setVolume(next);
          setMuted(false);
          respond("Player volume increased.");
          break;
        }
        case "volume-down": {
          const next = Math.max(0, video.volume - 0.1);
          video.volume = next;
          video.muted = next === 0;
          setVolume(next);
          setMuted(next === 0);
          respond("Player volume decreased.");
          break;
        }
        case "mute":
          video.muted = true;
          setMuted(true);
          respond("Player muted.");
          break;
        case "unmute":
          video.muted = false;
          setMuted(false);
          respond("Player unmuted.");
          break;
        case "fullscreen":
          if (document.fullscreenElement) {
            void document.exitFullscreen()
              .then(() => respond("Exited fullscreen."))
              .catch(() => respond("Could not exit fullscreen."));
          } else {
            void playerContainerRef.current?.requestFullscreen()
              .then(() => respond("Fullscreen enabled."))
              .catch(() => respond("Fullscreen is unavailable in this browser."));
          }
          break;
        case "speed-up": {
          const next = Math.min(2, Math.round((video.playbackRate + 0.25) * 100) / 100);
          video.playbackRate = next;
          setPlaybackRate(next);
          respond(`Playback speed set to ${next}x.`);
          break;
        }
        case "speed-down": {
          const next = Math.max(0.5, Math.round((video.playbackRate - 0.25) * 100) / 100);
          video.playbackRate = next;
          setPlaybackRate(next);
          respond(`Playback speed set to ${next}x.`);
          break;
        }
        default:
          respond("That player command is not supported.");
      }
    };

    window.addEventListener("viewers-tube:player-command", handleAssistantPlayerCommand);
    return () => window.removeEventListener(
      "viewers-tube:player-command",
      handleAssistantPlayerCommand
    );
  }, [videoId, url]);

  useEffect(() => {
    return () => {
      if (controlsHideTimer.current) clearTimeout(controlsHideTimer.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/videos/${encodeURIComponent(videoId)}/captions`)
      .then(response => response.ok ? response.json() : null)
      .then((data: { subtitles?: SubtitleTrack[]; chapters?: Chapter[] } | null) => {
        if (!active || !data) return;
        const tracks = Array.isArray(data.subtitles) ? data.subtitles : [];
        setSubtitleTracks(tracks);
        setChapters(Array.isArray(data.chapters) ? data.chapters : []);
        const defaultTrack = tracks.find(track => track.isDefault) || tracks[0];
        if (defaultTrack) setSelectedSubtitleId(defaultTrack.id);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [videoId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/videos/${encodeURIComponent(videoId)}/elements`, { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then((data: { elements?: VideoElement[] } | null) => {
        if (active) setVideoElements(Array.isArray(data?.elements) ? data.elements : []);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [videoId]);

  useEffect(() => {
    let active = true;
    let timedOut = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);

    fetch(`/api/videos/${encodeURIComponent(videoId)}/playback`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Playback unavailable.");
        return data;
      })
      .then((data) => {
        if (active) {
          setPlayback({
            videoId,
            url: data.url,
            hlsUrl: typeof data.hlsUrl === "string" ? data.hlsUrl : "",
          });
        }
      })
      .catch((err) => {
        if (active) {
          setPlaybackError({
            videoId,
            message: timedOut
              ? "Playback request timed out. Please try again."
              : err instanceof Error ? err.message : "Could not load video.",
          });
        }
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [videoId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;

    let hls: Hls | null = null;
    let active = true;

    const fallbackToMp4 = () => {
      if (!active || !video) return;
      hls?.destroy();
      hls = null;
      hlsRef.current = null;
      setQualityLevels([]);
      setQuality("auto");
      video.src = url;
      video.load();
    };

    if (hlsUrl && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 20,
        maxMaxBufferLength: 45,
        backBufferLength: 30,
        startLevel: -1,
        capLevelToPlayerSize: true,
        abrEwmaDefaultEstimate: 350000,
      });

      hlsRef.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (!active) return;
        const heights = Array.from(new Set(
          data.levels.map((level) => level.height).filter((height) => height > 0)
        )).sort((a, b) => a - b);
        setQualityLevels(heights);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.error("Adaptive playback failed; switching to original video.", data);
          fallbackToMp4();
        }
      });

      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
    } else if (
      hlsUrl &&
      video.canPlayType("application/vnd.apple.mpegurl")
    ) {
      video.src = hlsUrl;
      video.load();
    } else {
      video.src = url;
      video.load();
    }

    return () => {
      active = false;
      hls?.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
    };
  }, [url, hlsUrl]);

  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.currentLevel = quality === "auto"
      ? -1
      : hls.levels.findIndex((level) => level.height === Number(quality));
  }, [quality, qualityLevels]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  const stopVisualizer = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const startVisualizer = useCallback(() => {
    stopVisualizer();

    const canvas = canvasRef.current;
    const graph = graphRef.current;
    if (!canvas || !graph) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const data = new Uint8Array(graph.analyser.frequencyBinCount);

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;

      graph.analyser.getByteFrequencyData(data);
      context.clearRect(0, 0, width, height);

      const bars = 48;
      const gap = 3;
      const barWidth = (width - gap * (bars - 1)) / bars;

      for (let i = 0; i < bars; i++) {
        const value = data[Math.floor(i * data.length / bars)] || 0;
        const barHeight = Math.max(3, (value / 255) * height);

        const gradient = context.createLinearGradient(
          0, height, 0, height - barHeight
        );
        gradient.addColorStop(0, "#167eae");
        gradient.addColorStop(1, "#71f1e5");

        context.fillStyle = gradient;
        context.fillRect(
          i * (barWidth + gap),
          height - barHeight,
          barWidth,
          barHeight
        );
      }

      frameRef.current = requestAnimationFrame(draw);
    };

    draw();
  }, [stopVisualizer]);

  const enableAudio = async () => {
    const video = videoRef.current;
    if (!video) return;

    try {
      setAudioError("");

      let graph = graphRef.current;

      if (!graph) {
        const AudioContextClass =
          window.AudioContext ||
          (window as ExtendedWindow).webkitAudioContext;

        if (!AudioContextClass) {
          throw new Error("Web Audio is not supported by this browser.");
        }

        const context = new AudioContextClass();
        const source = context.createMediaElementSource(video);

        const bassFilter = context.createBiquadFilter();
        bassFilter.type = "lowshelf";
        bassFilter.frequency.value = 120;

        const trebleFilter = context.createBiquadFilter();
        trebleFilter.type = "highshelf";
        trebleFilter.frequency.value = 4000;

        const panner = context.createStereoPanner();
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;

        const gain = context.createGain();
        gain.gain.value = 1;

        source.connect(bassFilter);
        bassFilter.connect(trebleFilter);
        trebleFilter.connect(panner);
        panner.connect(analyser);
        analyser.connect(gain);
        gain.connect(context.destination);

        graph = {
          context,
          source,
          bass: bassFilter,
          treble: trebleFilter,
          panner,
          analyser,
          gain,
        };

        graphRef.current = graph;
      }

      await graph.context.resume();
      setAudioEnabled(true);
      startVisualizer();
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : "Audio effects could not start."
      );
      setAudioEnabled(false);
    }
  };

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    if (!audioEnabled) {
      graph.bass.gain.value = 0;
      graph.treble.gain.value = 0;
      graph.gain.gain.value = 1;
      graph.panner.pan.value = 0;
      return;
    }

    graph.bass.gain.value = bass;
    graph.treble.gain.value = treble;
    graph.gain.gain.value = boost / 100;
    graph.panner.pan.value =
      speaker === "left" ? -1 :
      speaker === "right" ? 1 : balance;
  }, [audioEnabled, bass, treble, boost, speaker, balance]);

  useEffect(() => {
    if (audioEnabled && visualizer) startVisualizer();
    else stopVisualizer();

    return stopVisualizer;
  }, [audioEnabled, visualizer, startVisualizer, stopVisualizer]);

  useEffect(() => {
    return () => {
      stopVisualizer();
      const graph = graphRef.current;
      graphRef.current = null;
      if (graph) void graph.context.close();
    };
  }, [stopVisualizer]);

  if (error) {
    return <p style={{ color: "#ffb5b5", marginTop: 20 }}>{error}</p>;
  }

  if (!url) {
    return <p style={{ color: "#536171", marginTop: 20 }}>
      Preparing secure playback...
    </p>;
  }

  const panel: React.CSSProperties = {
    background: "linear-gradient(145deg, #f3f6f9, #cbd3dc)",
    color: "#17212d",
    border: "1px solid #8b98a6",
    borderRadius: 11,
    padding: 12,
    marginTop: 8,
    boxShadow: "inset 0 1px 2px rgba(255,255,255,.85), 0 2px 5px rgba(20,30,40,.12)",
  };

  const button: React.CSSProperties = {
    background: "linear-gradient(180deg, #f9fbfd, #d8dfe6)",
    color: "#17212d",
    border: "1px solid #8996a4",
    borderRadius: 8,
    padding: "8px 11px",
    cursor: "pointer",
  };

  return (
    <div
      className="native-lcd-frame"
      style={{
        boxSizing: "border-box",
        width: "100%",
        maxWidth: "100%",
        minWidth: 0,
        background: "linear-gradient(145deg, #f8fafc 0%, #aeb8c4 22%, #e8edf2 48%, #8996a5 100%)",
        border: "1px solid #d5dde6",
        borderRadius: 20,
        padding: 9,
        boxShadow: "0 18px 48px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.9)",
      }}
    >
      <div
        ref={playerContainerRef}
        data-viewers-tube-video-id={videoId}
        onMouseMove={showPlayerControls}
        onMouseEnter={showPlayerControls}
        onMouseLeave={() => scheduleControlsHide(700)}
        onTouchStart={showPlayerControls}
        onKeyDown={showPlayerControls}
        onFocusCapture={showPlayerControls}
        onBlurCapture={() => scheduleControlsHide(700)}
        style={{
          boxSizing: "border-box",
          position: "relative",
          width: isFullscreen ? "100vw" : "100%",
          maxWidth: "100%",
          minWidth: 0,
          height: isFullscreen ? "100vh" : "auto",
          lineHeight: 0,
          background: "#000",
          borderRadius: isFullscreen ? 0 : 10,
          overflow: "hidden",
          display: isFullscreen ? "flex" : "block",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
      <video
        ref={videoRef}
        autoPlay={autoplay}
        tabIndex={0}
        aria-label="Video player. Use left and right arrows to seek, up and down arrows for volume, and Enter or Space to play or pause."
        onKeyDown={(event) => {
          const video = videoRef.current;
          if (!video) return;

          // Leave native buttons, sliders, and dropdowns to their own controls.
          if (event.target !== event.currentTarget) return;

          const key = event.key;

          if (key === "ArrowLeft" || key === "ArrowRight") {
            event.preventDefault();
            const step = key === "ArrowLeft" ? -10 : 10;
            const limit = Number.isFinite(video.duration)
              ? video.duration
              : Math.max(video.currentTime + step, 0);
            video.currentTime = Math.max(0, Math.min(limit, video.currentTime + step));
            setCurrentTime(video.currentTime);
            showPlayerControls();
            return;
          }

          if (key === "ArrowUp" || key === "ArrowDown") {
            event.preventDefault();
            const next = Math.max(
              0,
              Math.min(1, video.volume + (key === "ArrowUp" ? 0.05 : -0.05))
            );
            video.volume = next;
            video.muted = next === 0;
            setVolume(next);
            setMuted(next === 0);
            showPlayerControls();
            return;
          }

          if (
            key === "Enter" ||
            key === " " ||
            event.code === "Space" ||
            key === "MediaPlayPause"
          ) {
            event.preventDefault();
            if (video.paused) {
              void video.play().catch(error =>
                console.error("Remote playback failed:", error)
              );
            } else {
              video.pause();
            }
            showPlayerControls();
            return;
          }

          if (key === "Escape" && document.fullscreenElement) {
            event.preventDefault();
            void document.exitFullscreen().catch(error =>
              console.error("Remote fullscreen exit failed:", error)
            );
          }
        }}
        playsInline
        preload="metadata"
        onPlay={() => {
          setIsPlaying(true);
          saveWatchHistory();
          scheduleControlsHide(2500);
        }}
        onPause={() => {
          setIsPlaying(false);
          setControlsVisible(true);
          if (controlsHideTimer.current) clearTimeout(controlsHideTimer.current);
          saveWatchHistory();
        }}
        onEnded={() => {
          setIsPlaying(false);
          setControlsVisible(true);
          if (controlsHideTimer.current) clearTimeout(controlsHideTimer.current);
          saveWatchHistory();
        }}
        onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
        onTimeUpdate={() => {
          const currentTime = videoRef.current?.currentTime ?? 0;
          setCurrentTime(currentTime);
          if (videoRef.current && Number.isFinite(videoRef.current.duration)) setDuration(videoRef.current.duration);
          if (Date.now() - lastHistorySaveAt.current >= 15000) {
            saveWatchHistory();
          }
          if (captionsEnabled) {
            const cue = captionCues.find(item =>
              currentTime >= item.start && currentTime < item.end
            );
            setActiveCaption(cue?.text || "");
          } else {
            setActiveCaption("");
          }
        }}
        style={{
          display: "block",
          width: "100%",
          aspectRatio: "16 / 9",
          background: "#000",
          borderRadius: 10,
          maxHeight: isFullscreen ? "100vh" : (theater ? "none" : undefined),
          height: isFullscreen ? "100%" : undefined,
          objectFit: isFullscreen ? "contain" : undefined,
        }}
      >
        Your browser does not support HTML video playback.
      </video>

      {url && !isPlaying && (
        <button
          type="button"
          aria-label="Play video"
          title="Play video"
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            void video.play().catch(error => {
              console.error("Playback failed:", error);
            });
          }}
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            height: "100%",
            padding: 16,
            border: 0,
            background: "rgba(0,0,0,.22)",
            cursor: "pointer",
            lineHeight: 1,
          }}
        >
          <span style={{
            position: "relative",
            display: "block",
            width: "clamp(104px, 22%, 172px)",
            aspectRatio: "1",
          }}>
            <img
              src="/images/viewers-tube-center-play-logo.webp"
              width={500}
              height={500}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                display: "block",
                width: "100%",
                height: "100%",
                objectFit: "contain",
                borderRadius: 18,
                filter: "drop-shadow(0 5px 18px rgba(0,0,0,.65))",
              }}
            />
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: "translate(-50%, -50%)",
                display: "grid",
                placeItems: "center",
                width: 64,
                height: 64,
                paddingLeft: 5,
                borderRadius: "50%",
                color: "#fff",
                background: "rgba(0,0,0,.76)",
                border: "2px solid rgba(255,255,255,.95)",
                boxShadow: "0 3px 18px rgba(0,0,0,.55)",
                fontSize: 30,
                lineHeight: 1,
              }}
            >
              ▶
            </span>
          </span>
        </button>
      )}

      {videoElements
        .filter(item => currentTime * 1000 >= item.startMs &&
          currentTime * 1000 < item.startMs + item.durationMs)
        .slice(0, 2)
        .map(item => {
          let safeExternalHref: string | null = null;
          if (item.targetUrl) {
            try {
              const url = new URL(item.targetUrl);
              if (url.protocol === "https:" && !url.username && !url.password) {
                safeExternalHref = url.toString();
              }
            } catch {
              safeExternalHref = null;
            }
          }
          const href = item.targetVideoId
            ? `/watch?provider=viewers_tube&id=${encodeURIComponent(item.targetVideoId)}`
            : safeExternalHref;
          return (
            <div key={item.id} style={{
              position: "absolute",
              top: item.type === "CARD" ? 16 : "auto",
              right: 16,
              bottom: item.type === "CARD" ? "auto" : 78,
              zIndex: 7,
              maxWidth: "min(78%, 340px)",
              padding: 12,
              borderRadius: 12,
              background: "rgba(5,12,23,.94)",
              border: "1px solid rgba(112,229,237,.65)",
              color: "#fff",
              boxShadow: "0 8px 28px rgba(0,0,0,.45)",
              pointerEvents: "auto",
              lineHeight: 1.35,
            }}>
              <div style={{ fontSize: 10, letterSpacing: 1, color: "#78e9ed", fontWeight: 800 }}>
                {item.type === "CARD" ? "RECOMMENDED" : "UP NEXT"}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, margin: "5px 0 9px", overflowWrap: "anywhere" }}>
                {item.title}
              </div>
              {href && (
                <a href={href} target={safeExternalHref ? "_blank" : undefined}
                  rel={safeExternalHref ? "noopener noreferrer" : undefined}
                  style={{
                    display: "inline-block", borderRadius: 7, padding: "7px 10px",
                    background: "#20c7cc", color: "#04131b", fontSize: 12, fontWeight: 800,
                    textDecoration: "none",
                  }}>
                  {item.type === "CARD" ? "Open recommendation" : "Open"}
                </a>
              )}
            </div>
          );
        })}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 5,
          pointerEvents: "none",
          borderRadius: 10,
        }}
      >
        <div style={{
          position: "absolute",
          left: 8,
          right: 8,
          bottom: 8,
          boxSizing: "border-box",
          minWidth: 0,
          zIndex: 8,
          display: "flex",
          flexDirection: "column",
          gap: 5,
          padding: "7px 9px",
          borderRadius: 10,
          background: "linear-gradient(180deg, rgba(12,18,29,.78), rgba(3,7,14,.96))",
          border: "1px solid rgba(255,255,255,.16)",
          boxShadow: "0 3px 14px rgba(0,0,0,.3)",
          pointerEvents: controlsVisible ? "auto" : "none",
          opacity: controlsVisible ? 1 : 0,
          visibility: controlsVisible ? "visible" : "hidden",
          transform: controlsVisible ? "translateY(0)" : "translateY(8px)",
          transition: "opacity 220ms ease, transform 220ms ease, visibility 220ms",
          lineHeight: 1.2,
        }} aria-hidden={!controlsVisible}>
          <input
            aria-label="Video timeline"
            type="range"
            min={0}
            max={Math.max(duration, 1)}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={event => {
              const next = Number(event.target.value);
              if (videoRef.current) {
                videoRef.current.currentTime = next;
                setCurrentTime(next);
              }
            }}
            style={{ width: "100%", height: 4, margin: 0, accentColor: "#20c7cc", cursor: "pointer" }}
          />

          <div style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            width: "100%",
            minWidth: 0,
            boxSizing: "border-box",
            gap: 7,
            color: "#fff",
            fontSize: 12,
          }}>
            <button
              type="button"
              aria-label={isPlaying ? "Pause video" : "Play video"}
              title={isPlaying ? "Pause" : "Play"}
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                if (video.paused) void video.play().catch(err => console.error("Playback failed:", err));
                else video.pause();
              }}
              style={{ ...button, background: "rgba(255,255,255,.14)", color: "#fff", border: "1px solid rgba(255,255,255,.3)", padding: "6px 10px", fontWeight: 700 }}
            >
              {isPlaying ? "Ⅱ" : "▶"}
            </button>

            <span style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
              {Math.floor(currentTime / 60)}:{String(Math.floor(currentTime % 60)).padStart(2, "0")}
              {" / "}
              {Number.isFinite(duration) && duration > 0
                ? `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}`
                : "--:--"}
            </span>

            <button
              type="button"
              aria-label={muted ? "Unmute" : "Mute"}
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (videoRef.current) videoRef.current.muted = next;
              }}
              style={{ ...button, background: "rgba(255,255,255,.12)", color: "#fff", border: "1px solid rgba(255,255,255,.25)", padding: "6px 8px" }}
            >
              {muted ? "🔇" : "🔊"}
            </button>

            <input
              aria-label="Volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={event => {
                const next = Number(event.target.value);
                setVolume(next);
                setMuted(next === 0);
                if (videoRef.current) {
                  videoRef.current.volume = next;
                  videoRef.current.muted = next === 0;
                }
              }}
              style={{ width: 65, accentColor: "#20c7cc", cursor: "pointer" }}
            />

            <button
              type="button"
              aria-pressed={captionsEnabled}
              title={subtitleTracks.length ? "Toggle captions" : "No captions uploaded yet"}
              onClick={() => {
                setCaptionsEnabled(value => !value);
                setActiveCaption("");
              }}
              style={{
                ...button,
                background: captionsEnabled ? "#087f83" : "rgba(255,255,255,.12)",
                color: "#fff",
                border: "1px solid rgba(255,255,255,.3)",
                padding: "6px 9px",
                fontWeight: 700,
              }}
            >
              CC {captionsEnabled ? "ON" : "OFF"}
            </button>

            {captionsEnabled && subtitleTracks.length > 0 && (
              <select
                aria-label="Caption language"
                value={selectedSubtitleId}
                onChange={event => {
                  setSelectedSubtitleId(event.target.value);
                  setActiveCaption("");
                }}
                style={{
                  ...button,
                  maxWidth: "min(35vw, 150px)",
                  background: "#152236",
                  color: "#fff",
                  padding: "6px 7px",
                }}
              >
                {subtitleTracks.map(track => (
                  <option key={track.id} value={track.id}>
                    {track.label} · {track.languageName}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              aria-pressed={visualizer}
              onClick={() => setVisualizer(value => !value)}
              style={{
                ...button,
                background: visualizer ? "#087f83" : "rgba(255,255,255,.12)",
                color: "#fff",
                border: "1px solid rgba(255,255,255,.3)",
                padding: "6px 9px",
                fontWeight: 700,
              }}
            >
              EQ {visualizer ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              aria-pressed={isFullscreen}
              onClick={() => {
                void toggleFullscreen().catch(err => console.error("Fullscreen toggle failed:", err));
              }}
              style={{
                ...button,
                flex: "0 0 auto",
                marginLeft: "auto",
                whiteSpace: "nowrap",
                background: "rgba(255,255,255,.12)",
                color: "#fff",
                border: "1px solid rgba(255,255,255,.3)",
                padding: "6px 9px",
              }}
            >
              ⛶
            </button>
          </div>
        </div>

        {visualizer && (
          <div style={{
            position: "absolute",
            bottom: 88,
            left: 10,
            right: 10,
            width: "auto",
            minWidth: 0,
            padding: "5px 9px",
            borderRadius: 10,
            background: "rgba(5,12,23,.88)",
            border: "1px solid rgba(112,229,237,.55)",
            boxShadow: "0 4px 18px rgba(0,0,0,.35)",
            color: "#fff",
            pointerEvents: "none",
          }}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 6,
              fontSize: 10,
              letterSpacing: 1,
              color: "#78e9ed",
              marginBottom: 2,
            }}>
              <strong>LIVE AUDIO EQ</strong>
              <span>{audioEnabled ? "ACTIVE" : "STANDBY"}</span>
            </div>
            <canvas
              ref={canvasRef}
              width={720}
              height={100}
              style={{
                display: "block",
                width: "100%",
                height: 22,
              }}
            />

          </div>
        )}

        {captionsEnabled && activeCaption && (
          <div
            aria-live="polite"
            style={{
              position: "absolute",
              left: 12,
              right: 12,
              bottom: 88,
              margin: "0 auto",
              width: "fit-content",
              maxWidth: "calc(100% - 24px)",
              padding: "8px 14px",
              borderRadius: 8,
              background: "rgba(0,0,0,.82)",
              color: "#fff",
              fontSize: "clamp(13px, 2vw, 19px)",
              fontWeight: 600,
              lineHeight: 1.4,
              textAlign: "center",
              overflowWrap: "anywhere",
              textShadow: "0 1px 2px #000",
            }}
          >
            {activeCaption}
          </div>
        )}
      </div>
      </div>

      {chapters.length > 0 && (
        <section style={{ ...panel, marginTop: 10 }} aria-label="Video chapters">
          <strong>Chapters</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 9 }}>
            {chapters.map(chapter => (
              <button
                key={chapter.id}
                type="button"
                style={button}
                onClick={() => {
                  const video = videoRef.current;
                  if (video) {
                    video.currentTime = chapter.startMs / 1000;
                    void video.play().catch(() => {});
                  }
                }}
              >
                {Math.floor(chapter.startMs / 60000)}:{String(Math.floor(chapter.startMs / 1000) % 60).padStart(2, "0")} · {chapter.title}
              </button>
            ))}
          </div>
        </section>
      )}
      <section style={{ ...panel, marginTop: 10 }}>
        <div style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 12,
        }}>
          <label style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span>Quality</span>
            <select
              value={quality}
              onChange={(event) => setQuality(event.target.value)}
              style={{ ...button, padding: "8px 10px" }}
            >
              <option value="auto">Auto</option>
              {qualityLevels.map((height) => (
                <option key={height} value={String(height)}>{height}p</option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span>Speed</span>
            <select
              value={playbackRate}
              onChange={(event) => setPlaybackRate(Number(event.target.value))}
              style={{ ...button, padding: "8px 10px" }}
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => (
                <option key={rate} value={rate}>
                  {rate === 1 ? "Normal" : `${rate}×`}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            style={button}
            onClick={() => setTheater((value) => !value)}
            aria-pressed={theater}
          >
            {theater ? "Exit theater" : "Theater mode"}
          </button>

          <button
            type="button"
            style={button}
            onClick={() => {
              const video = videoRef.current;
              if (video?.requestPictureInPicture) {
                void video.requestPictureInPicture().catch((err) =>
                  console.error("Picture-in-Picture unavailable:", err)
                );
              }
            }}
          >
            Picture-in-Picture
          </button>

          <button
            type="button"
            style={button}
            aria-pressed={isFullscreen}
            onClick={() => {
              void toggleFullscreen().catch(err =>
                console.error("Fullscreen toggle failed:", err)
              );
            }}
          >
            {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          </button>

          <span style={{ color: "#526171", fontSize: 12 }}>
            {hlsUrl ? "Adaptive stream available" : "Original video stream"}
          </span>
        </div>
      </section>

      <section style={panel}>
        <div style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}>
          <div>
            <strong style={{ fontSize: 17 }}>Audio Studio</strong>
            <div style={{ color: "#526171", fontSize: 12, marginTop: 4 }}>
              Equalizer · Stereo · Bass · Treble · Volume boost
            </div>
          </div>

          <button
            type="button"
            style={button}
            onClick={audioEnabled ? () => {
              setAudioEnabled(false);
              stopVisualizer();
            } : enableAudio}
          >
            {audioEnabled ? "Turn effects off" : "Enable audio effects"}
          </button>
        </div>

        {audioError && (
          <p role="status" style={{ color: "#ffb5b5", fontSize: 13 }}>
            {audioError}
          </p>
        )}

        {audioEnabled && (
          <>
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))",
              gap: 18,
              marginTop: 20,
            }}>
              <label>
                <strong>Bass</strong>
                <span style={{ float: "right", color: "#79e5e9" }}>
                  {bass > 0 ? "+" : ""}{bass} dB
                </span>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={bass}
                  onChange={(event) => setBass(Number(event.target.value))}
                  style={{ display: "block", width: "100%", marginTop: 12 }}
                />
              </label>

              <label>
                <strong>Treble</strong>
                <span style={{ float: "right", color: "#79e5e9" }}>
                  {treble > 0 ? "+" : ""}{treble} dB
                </span>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={treble}
                  onChange={(event) => setTreble(Number(event.target.value))}
                  style={{ display: "block", width: "100%", marginTop: 12 }}
                />
              </label>

              <label>
                <strong>Volume boost</strong>
                <span style={{ float: "right", color: "#79e5e9" }}>
                  {boost}%
                </span>
                <input
                  type="range"
                  min="50"
                  max="200"
                  step="5"
                  value={boost}
                  onChange={(event) => setBoost(Number(event.target.value))}
                  style={{ display: "block", width: "100%", marginTop: 12 }}
                />
                <small style={{ color: "#536171" }}>
                  High boost may cause distortion.
                </small>
              </label>
            </div>

            <div style={{ marginTop: 22 }}>
              <strong>Stereo speaker output</strong>
              <div style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 9,
                marginTop: 10,
              }}>
                {(["left", "right", "both"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={speaker === mode}
                    style={{
                      ...button,
                      background: speaker === mode ? "#12616b" : "#1b2b40",
                      borderColor: speaker === mode ? "#70e5ed" : "#425b77",
                    }}
                    onClick={() => setSpeaker(mode)}
                  >
                    {mode === "left" ? "◀ Left speaker" :
                     mode === "right" ? "Right speaker ▶" :
                     "◀ Both speakers ▶"}
                  </button>
                ))}
              </div>
            </div>

            {speaker === "both" && (
              <label style={{ display: "block", marginTop: 18 }}>
                <strong>Stereo balance</strong>
                <span style={{ float: "right", color: "#79e5e9" }}>
                  {balance === 0 ? "Center" : balance < 0 ? "Left" : "Right"}
                </span>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.05"
                  value={balance}
                  onChange={(event) => setBalance(Number(event.target.value))}
                  style={{ display: "block", width: "100%", marginTop: 12 }}
                />
              </label>
            )}

            <button
              type="button"
              style={{ ...button, marginTop: 20 }}
              onClick={() => {
                setBass(0);
                setTreble(0);
                setBoost(100);
                setSpeaker("both");
                setBalance(0);
              }}
            >
              Reset audio settings
            </button>
          </>
        )}

        {!audioEnabled && (
          <p style={{ color: "#536171", fontSize: 13, marginTop: 15 }}>
            Standard playback is unchanged. Enable Audio Studio to use the
            equalizer and stereo effects.
          </p>
        )}
      </section>
    </div>
  );
}
