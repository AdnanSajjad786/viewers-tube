"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Room } from "livekit-client";

type LiveStream = {
  id: string;
  title: string;
  description: string | null;
  streamPath: string;
  visibility: "PUBLIC" | "PRIVATE";
  enabled: boolean;
  isLive: boolean;
  createdAt: string;
  endedAt: string | null;
  playbackUrl: string;
  hlsEnabled: boolean;
};

type CreatedStream = {
  publishUrl: string;
  playbackUrl: string;
  watchUrl: string;
  warning: string;
};

type IntegrationState = {
  twitch: {
    connected: boolean;
    login: string | null;
    displayName: string | null;
    streamKeyPermission: boolean;
    streamKeyConfigured: boolean;
    oauthConfigured: boolean;
  };
  oneStream: {
    connected: boolean;
    enabled: boolean;
    label: string | null;
  };
};

type RelayInfo = {
  destination: "TWITCH" | "ONESTREAM";
  status: string;
  enabled: boolean;
  attempts: number;
  lastError: string | null;
};

type LiveInvite = {
  id: string;
  invitedEmail: string | null;
  canPublish: boolean;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};

export function StudioLivePanel() {
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [loading, setLoading] = useState(true);
  const [mediaServerStatus, setMediaServerStatus] = useState<
    "checking" | "available" | "unavailable"
  >("checking");
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [created, setCreated] = useState<CreatedStream | null>(null);
  const [busy, setBusy] = useState(false);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevice, setVideoDevice] = useState("");
  const [audioDevice, setAudioDevice] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [integrations, setIntegrations] = useState<IntegrationState>({
    twitch: {
      connected: false,
      login: null,
      displayName: null,
      streamKeyPermission: false,
      streamKeyConfigured: false,
      oauthConfigured: false,
    },
    oneStream: { connected: false, enabled: false, label: null },
  });
  const [relayStates, setRelayStates] = useState<Record<string, RelayInfo>>({});
  const [oneStreamTarget, setOneStreamTarget] = useState("");
  const [manualTwitchKey, setManualTwitchKey] = useState("");
  const [oneStreamLabel, setOneStreamLabel] = useState("OneStream Live");
  const [inviteStreamId, setInviteStreamId] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteCanPublish, setInviteCanPublish] = useState(false);
  const [inviteUrl, setInviteUrl] = useState("");
  const [invites, setInvites] = useState<LiveInvite[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [ingressDetails, setIngressDetails] = useState("");

  const previewRef = useRef<HTMLVideoElement | null>(null);
  const mediaRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const liveKitRoomRef = useRef<Room | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);

  const loadRelayStatuses = useCallback(async (items: LiveStream[]) => {
    const results = await Promise.all(items.map(async (stream) => {
      try {
        const response = await fetch(
          `/api/studio/live/${encodeURIComponent(stream.id)}/relays`,
          { cache: "no-store" }
        );
        if (!response.ok) return [];
        const data = await response.json();
        return (Array.isArray(data.relays) ? data.relays : []).map((relay: RelayInfo) => ({
          key: `${stream.id}:${relay.destination}`,
          relay,
        }));
      } catch {
        return [];
      }
    }));

    const next: Record<string, RelayInfo> = {};
    for (const entries of results) {
      for (const entry of entries) next[entry.key] = entry.relay;
    }
    setRelayStates((previous) => ({ ...previous, ...next }));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/studio/live", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load live sessions.");
      const nextStreams: LiveStream[] = Array.isArray(data.streams) ? data.streams : [];
      setMediaServerStatus(
        data.mediaServerStatus === "available" ? "available" : "unavailable"
      );
      setStreams(nextStreams);
      await loadRelayStatuses(nextStreams);
      setError(data.message || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load live sessions.");
    } finally {
      setLoading(false);
    }
  }, [loadRelayStatuses]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        void load();
        void loadIntegrations();
      }
    });
    return () => { active = false; };
  }, [load]);

  async function loadIntegrations() {
    try {
      const response = await fetch("/api/studio/live/integrations", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load integrations.");
      setIntegrations(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load integrations.");
    }
  }



  async function saveManualTwitchKey() {
    if (!manualTwitchKey.trim()) {
      setError("Enter your Twitch stream key.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/studio/live/integrations/twitch", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ streamKey: manualTwitchKey.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save Twitch stream key.");
      setManualTwitchKey("");
      await Promise.all([loadIntegrations(), load()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Twitch stream key.");
    } finally {
      setBusy(false);
    }
  }

  async function saveOneStream() {
    if (!oneStreamTarget.trim()) {
      setError("Enter your OneStream RTMP or RTMPS destination URL.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/studio/live/integrations/onestream", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUrl: oneStreamTarget.trim(),
          label: oneStreamLabel.trim() || "OneStream Live",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not connect OneStream.");
      setOneStreamTarget("");
      await loadIntegrations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect OneStream.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnectIntegration(destination: "TWITCH" | "ONESTREAM") {
    if (!window.confirm(`Disconnect ${destination === "TWITCH" ? "Twitch" : "OneStream"}?`)) return;

    setBusy(true);
    setError("");
    try {
      const endpoint = destination === "TWITCH"
        ? "/api/studio/live/integrations/twitch"
        : "/api/studio/live/integrations/onestream";
      const response = await fetch(endpoint, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not disconnect integration.");
      await Promise.all([loadIntegrations(), load()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect integration.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleRelay(
    stream: LiveStream,
    destination: "TWITCH" | "ONESTREAM",
    enabled: boolean
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/live/${encodeURIComponent(stream.id)}/relays`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ destination, enabled }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not update ${destination} relay.`);
      await loadRelayStatuses([stream]);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not update ${destination} relay.`);
    } finally {
      setBusy(false);
    }
  }

  function startLocalRecording(streamTitle: string) {
    if (!mediaRef.current) throw new Error("Camera and microphone are unavailable.");
    if (typeof MediaRecorder === "undefined") {
      throw new Error("This browser does not support local recording.");
    }

    const mimeType = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ].find((type) => MediaRecorder.isTypeSupported(type));

    const recorder = new MediaRecorder(
      mediaRef.current,
      mimeType ? { mimeType } : undefined
    );

    recordingChunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordingChunksRef.current.push(event.data);
    };

    recorder.onstop = () => {
      const chunks = recordingChunksRef.current;
      recordingChunksRef.current = [];
      recorderRef.current = null;
      setRecording(false);

      if (!chunks.length) return;

      const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeTitle = streamTitle.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "") || "live-session";
      link.href = url;
      link.download = `${safeTitle}-${new Date().toISOString().replace(/[:.]/g, "-")}.webm`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    };

    recorderRef.current = recorder;
    recorder.start(1000);
    setRecording(true);
  }

  function finishLocalRecording() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return Promise.resolve();

    return new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      recorder.stop();
    });
  }

  const stopLocalMedia = useCallback(() => {
    if (liveKitRoomRef.current) { void liveKitRoomRef.current.disconnect(); liveKitRoomRef.current = null; }
    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }
    if (mediaRef.current) {
      mediaRef.current.getTracks().forEach((track) => track.stop());
      mediaRef.current = null;
    }
    if (previewRef.current) previewRef.current.srcObject = null;
    setPreviewing(false);
    setPublishingId(null);
  }, []);

  useEffect(() => {
    return () => {
      peerRef.current?.close();
      void liveKitRoomRef.current?.disconnect();
      mediaRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function startPreview() {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is unavailable. Use localhost or a secure HTTPS connection.");
      }

      stopLocalMedia();

      const media = await navigator.mediaDevices.getUserMedia({
        video: videoDevice ? { deviceId: { exact: videoDevice } } : true,
        audio: {
          ...(audioDevice ? { deviceId: { exact: audioDevice } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });

      mediaRef.current = media;
      if (previewRef.current) previewRef.current.srcObject = media;

      const available = await navigator.mediaDevices.enumerateDevices();
      setDevices(available.filter((device) =>
        device.kind === "videoinput" || device.kind === "audioinput"
      ));
      setPreviewing(true);
    } catch (err) {
      stopLocalMedia();
      setError(err instanceof Error ? err.message : "Could not access camera or microphone.");
    }
  }

  async function startBrowserLive(stream: LiveStream) {
    setBusy(true); setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access requires localhost or HTTPS.");
      if (!mediaRef.current) {
        const media = await navigator.mediaDevices.getUserMedia({
          video: videoDevice ? { deviceId: { exact: videoDevice } } : true,
          audio: { ...(audioDevice ? { deviceId: { exact: audioDevice } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: false },
        });
        mediaRef.current = media;
        if (previewRef.current) previewRef.current.srcObject = media;
        setPreviewing(true);
        const available = await navigator.mediaDevices.enumerateDevices();
        setDevices(available.filter((device) => device.kind === "videoinput" || device.kind === "audioinput"));
      }
      const response = await fetch(`/api/studio/live/${encodeURIComponent(stream.id)}/livekit-token`, { method: "POST", cache: "no-store" });
      if (response.status === 503) { setBusy(false); await startWhipBrowserLive(stream); return; }
      const credentials = await response.json();
      if (!response.ok || typeof credentials.url !== "string" || typeof credentials.token !== "string") throw new Error(credentials.error || "Could not authorize LiveKit publishing.");
      const room = new Room({ adaptiveStream: true, dynacast: true });
      liveKitRoomRef.current = room;
      await room.connect(credentials.url, credentials.token);
      for (const track of mediaRef.current!.getTracks()) await room.localParticipant.publishTrack(track);
      setPublishingId(stream.id);
      try { startLocalRecording(stream.title); } catch (recordingError) { setError(recordingError instanceof Error ? recordingError.message : "Local recording could not start."); }
      await load();
    } catch (err) {
      if (liveKitRoomRef.current) { await liveKitRoomRef.current.disconnect(); liveKitRoomRef.current = null; }
      setError(err instanceof Error ? err.message : "Could not start LiveKit browser broadcast.");
    } finally { setBusy(false); }
  }

  async function startWhipBrowserLive(stream: LiveStream) {
    setBusy(true);
    setError("");

    let peer: RTCPeerConnection | null = null;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access requires localhost or HTTPS.");
      }

      if (!mediaRef.current) {
        const media = await navigator.mediaDevices.getUserMedia({
          video: videoDevice ? { deviceId: { exact: videoDevice } } : true,
          audio: {
          ...(audioDevice ? { deviceId: { exact: audioDevice } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
        });
        mediaRef.current = media;
        if (previewRef.current) previewRef.current.srcObject = media;
        setPreviewing(true);

        const available = await navigator.mediaDevices.enumerateDevices();
        setDevices(available.filter((device) =>
          device.kind === "videoinput" || device.kind === "audioinput"
        ));
      }

      const credentialResponse = await fetch(
        `/api/studio/live/${encodeURIComponent(stream.id)}/browser-credentials`,
        { method: "POST", cache: "no-store" },
      );
      const credentials = await credentialResponse.json();

      if (!credentialResponse.ok) {
        throw new Error(credentials.error || "Could not prepare browser publishing.");
      }

      peer = new RTCPeerConnection();
      peerRef.current = peer;

      mediaRef.current!.getTracks().forEach((track) => {
        peer!.addTrack(track, mediaRef.current!);
      });

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);

      // Wait for ICE gathering so the SDP can be sent in one WHIP request.
      if (peer.iceGatheringState !== "complete") {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => {
            reject(new Error("Network connection setup timed out. Please try again."));
          }, 15000);

          const checkIce = () => {
            if (peer!.iceGatheringState === "complete") {
              window.clearTimeout(timeout);
              peer!.removeEventListener("icegatheringstatechange", checkIce);
              resolve();
            }
          };

          peer!.addEventListener("icegatheringstatechange", checkIce);
        });
      }

      const whipUrl = typeof credentials.whipUrl === "string" ? credentials.whipUrl : "";
      if (!whipUrl || !whipUrl.startsWith("https://")) {
        throw new Error("Browser broadcasting is not configured. Ask the administrator to set MEDIAMTX_WHIP_PUBLIC_URL.");
      }
      const authorization = btoa(`${credentials.username}:${credentials.password}`);

      const response = await fetch(whipUrl, {
        method: "POST",
        headers: {
          Authorization: `Basic ${authorization}`,
          "Content-Type": "application/sdp",
          Accept: "application/sdp",
        },
        body: peer.localDescription?.sdp,
      });

      if (!response.ok) {
        throw new Error(`Media server rejected browser publishing (HTTP ${response.status}).`);
      }

      const answer = await response.text();

      await peer.setRemoteDescription({
        type: "answer",
        sdp: answer,
      });

      setPublishingId(stream.id);
      try {
        startLocalRecording(stream.title);
        setError("");
      } catch (recordingError) {
        setError(recordingError instanceof Error ? recordingError.message : "Local recording could not start.");
      }
      await load();
    } catch (err) {
      peer?.close();
      if (peerRef.current === peer) peerRef.current = null;
      setError(err instanceof Error ? err.message : "Could not start browser live video.");
    } finally {
      setBusy(false);
    }
  }

  async function createStream(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setCreated(null);

    try {
      const response = await fetch("/api/studio/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, visibility }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create stream.");

      setCreated({
        publishUrl: typeof data.publishUrl === "string" ? data.publishUrl : "",
        playbackUrl: typeof data.playbackUrl === "string" ? data.playbackUrl : "",
        watchUrl: typeof data.watchUrl === "string" ? data.watchUrl : "",
        warning: typeof data.warning === "string" ? data.warning : "Stream created.",
      });
      setTitle("");
      setDescription("");
      setVisibility("PUBLIC");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create stream.");
    } finally {
      setBusy(false);
    }
  }

  async function provisionManagedIngress(stream: LiveStream) {
    setBusy(true);
    setError("");
    setIngressDetails("");
    try {
      const response = await fetch(`/api/studio/live/${encodeURIComponent(stream.id)}/ingress`, {
        method: "POST",
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not provision LiveKit RTMP/WHIP ingress.");
      setIngressDetails(JSON.stringify({ stream: stream.title, ...data }, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not provision managed ingress.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleHls(stream: LiveStream) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/studio/live/${encodeURIComponent(stream.id)}/hls`, {
        method: stream.hlsEnabled ? "DELETE" : "POST",
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update HLS output.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update HLS output.");
    } finally {
      setBusy(false);
    }
  }

  async function stopStream(stream: LiveStream) {
    if (!window.confirm(`Stop and disable "${stream.title}"? This revokes its publishing credentials.`)) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        `/api/studio/live/${encodeURIComponent(stream.id)}`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not stop stream.");

      if (publishingId === stream.id) {
        await finishLocalRecording();
        stopLocalMedia();
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not stop stream.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteStream(stream: LiveStream) {
    if (stream.enabled || stream.isLive) {
      setError("Stop this broadcast before deleting it.");
      return;
    }

    if (!window.confirm(
      `Permanently delete "${stream.title}"? This removes its broadcast entry. Downloaded recordings on your device will not be deleted.`
    )) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        `/api/studio/live/${encodeURIComponent(stream.id)}/delete`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete broadcast.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete broadcast.");
    } finally {
      setBusy(false);
    }
  }

  async function loadInvites(streamId: string) {
    if (!streamId) { setInvites([]); return; }
    try {
      const response = await fetch(`/api/studio/live/${encodeURIComponent(streamId)}/invites`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load invitations.");
      setInvites(Array.isArray(result.invites) ? result.invites : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load invitations.");
    }
  }

  async function createFamilyInvite() {
    if (!inviteStreamId || inviteBusy) return;
    setInviteBusy(true);
    setError("");
    setInviteUrl("");
    try {
      const response = await fetch(`/api/studio/live/${encodeURIComponent(inviteStreamId)}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(inviteEmail.trim() ? { email: inviteEmail.trim() } : {}),
          canPublish: inviteCanPublish,
          expiresInHours: 24,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create invitation.");
      setInviteUrl(typeof result.inviteUrl === "string" ? result.inviteUrl : "");
      setInviteEmail("");
      await loadInvites(inviteStreamId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create invitation.");
    } finally {
      setInviteBusy(false);
    }
  }

  async function revokeFamilyInvite(inviteId: string) {
    if (!inviteStreamId || inviteBusy || !window.confirm("Revoke this family invitation?")) return;
    setInviteBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/studio/live/${encodeURIComponent(inviteStreamId)}/invites`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not revoke invitation.");
      await loadInvites(inviteStreamId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke invitation.");
    } finally {
      setInviteBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      setError("Clipboard access failed. Select and copy the value manually.");
    }
  }

  return (
    <div className="space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Live broadcast control</h3>
          <p className="text-xs text-slate-400">
            Broadcast directly from your browser or use optional OBS publishing.
          </p>
        </div>
        <button onClick={() => void load()} className="rounded-md border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10">
          Refresh status
        </button>
      </div>


      {/* VIEWERS_TUBE_PERMANENT_LIVE_GUIDE */}
      <section className="mt-6 rounded-xl border border-white/10 bg-black/10 p-4 space-y-5">
        <div>
          <h3 className="text-lg font-semibold">Live streaming guides</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Broadcast from a computer or phone, invite family into a private two-way video room, or watch a stream from another device.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">1. OBS Studio (optional desktop broadcaster)</h4>
          <p className="text-sm">
            OBS is optional. You do not need a laptop or OBS for the in-browser LiveKit family video feature.
          </p>
          <a className="inline-flex text-sm underline" href="https://obsproject.com/download" target="_blank" rel="noreferrer">
            Download OBS Studio from the official website
          </a>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Download the installer for Windows, macOS, or Linux from the official OBS website and install it.</li>
            <li>Open OBS and complete its initial setup. Add a source such as Display Capture, Window Capture, or Video Capture Device.</li>
            <li>In Viewers Tube Studio, create or select a stream and open its publishing details.</li>
            <li>In OBS, open Settings → Stream and choose Custom if a compatible RTMP(S) destination has been provided.</li>
            <li>Enter the server and stream key exactly as supplied by Viewers Tube. If the app supplies one complete publishing URL, follow the displayed instructions for that URL format instead.</li>
            <li>Keep publishing URLs and stream keys private. Start streaming in OBS and check the status in Viewers Tube.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            OBS publishing requires a reachable, correctly configured public RTMP(S) ingest endpoint. A local RTMP address is only reachable from the computer running that service; it is not a worldwide endpoint.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">2. Broadcast from a phone or browser</h4>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Open the Viewers Tube website over HTTPS in an up-to-date browser on your phone or computer and sign in.</li>
            <li>Open Studio, create or select your live stream, and choose the in-browser LiveKit broadcast option when available.</li>
            <li>Allow camera and microphone permissions. Select the preferred camera and microphone if the browser offers device choices.</li>
            <li>Check the camera preview and audio, then start the broadcast. Keep the browser tab open and the device connected to the internet.</li>
            <li>When finished, stop the broadcast and leave the room.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            The in-app LiveKit path is separate from MediaMTX WHIP publishing. WHIP is an additional browser-ingest route and requires its own public HTTPS endpoint; it is not required for a LiveKit family video room.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">3. Mobile-to-mobile live video — two phones in two different cars</h4>
          <p className="text-sm">
            This is the intended laptop-free family scenario. Both phones connect over the internet to the same LiveKit room; neither phone needs to connect to the other phone&apos;s Wi-Fi or to your home laptop.
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>On the first phone, open Viewers Tube Studio, sign in, create a stream, and set it to Private if the session is intended only for invited family.</li>
            <li>In the Studio family invitation controls, invite the other family member using the email address associated with their Viewers Tube account. Give them the participant camera/microphone publishing permission if you want both sides to speak and send video.</li>
            <li>On the second phone, open the invitation link. Sign in with the invited account/email if prompted, accept the invitation, and open the family live session.</li>
            <li>Both participants should allow camera and microphone access and join the same live room. Each can then use the in-call camera, microphone, and chat controls permitted by the room.</li>
            <li>Use a reliable mobile data or Wi-Fi connection. If a participant cannot join, check that the invitation is still valid, the correct account is signed in, and the room is still active.</li>
            <li>When the call is over, stop publishing or leave the room. The host can revoke an invitation or remove an accepted participant from the session.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            LiveKit provides real-time audio, video, and data transport. The app&apos;s invitation and access controls decide who may enter and who may publish. Actual phone-to-phone operation still needs a production deployment with the LiveKit secrets configured in the Cloudflare Worker and a test from separate mobile networks.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">4. LiveKit information and setup</h4>
          <p className="text-sm">
            Viewers Tube uses LiveKit for real-time room connections. LiveKit Cloud hosts the media service independently of your laptop; the application server must still be configured with the matching LiveKit URL, API key, and API secret.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li><a className="underline" href="https://cloud.livekit.io/" target="_blank" rel="noreferrer">LiveKit Cloud dashboard</a> — manage your project and obtain its connection details.</li>
            <li><a className="underline" href="https://docs.livekit.io/intro/cloud/" target="_blank" rel="noreferrer">Official LiveKit Cloud guide</a> — cloud project and service overview.</li>
            <li><a className="underline" href="https://docs.livekit.io/intro/basics/connect/" target="_blank" rel="noreferrer">Official connection guide</a> — how clients connect to a LiveKit room.</li>
            <li><a className="underline" href="https://docs.livekit.io/transport/self-hosting/deployment/" target="_blank" rel="noreferrer">Self-hosting deployment guide</a> — for operators choosing to host their own LiveKit server.</li>
          </ul>
          <p className="text-xs text-muted-foreground">
            Never paste API secrets into chat, invitation messages, or public code. Store them as server-side Cloudflare Worker secrets. A LiveKit URL in a local .env file alone does not configure the deployed website.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">5. Private family invitations and chat</h4>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Choose Private visibility when creating the family stream.</li>
            <li>Use the Studio invitation controls to invite the intended family member by their account email and assign only the permissions they need.</li>
            <li>Share the invitation link privately. The invitee should open it and sign in using the invited account.</li>
            <li>Use the in-room chat for messages during the live session. Chat availability depends on joining the authorized LiveKit room.</li>
            <li>Use the Studio invitation list to revoke access when it is no longer needed. Do not forward private invitation links to other people.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            Keep the stream private and invite only trusted accounts. A copied Watch link should not be treated as proof of authorization.
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">6. Watching on another phone or car display</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Open the Watch link in a supported, up-to-date browser. Private streams require the appropriate account authorization or accepted invitation.</li>
            <li>Keep the device online and the browser open while watching. Playback support can vary by phone, browser, and vehicle display.</li>
            <li>If playback or joining fails, check the connection, reload the page, verify the invitation/account, and try a supported browser.</li>
            <li>Only a passenger should operate the phone or car display. The driver must never watch, read chat, accept invitations, or control the stream while driving. Pull over and park safely before the driver interacts with the device.</li>
          </ul>
        </div>

        <div className="space-y-2">
          <h4 className="font-semibold">7. Service availability and limitations</h4>
          <p className="text-xs text-muted-foreground">
            The local configuration currently identifies a LiveKit Cloud project, but this does not by itself prove that the production Worker has its LiveKit secrets or that two remote phones have passed an end-to-end test. Public HLS playback and MediaMTX WHIP/RTMP publishing are separate delivery paths and must be tested/configured independently. Do not rely on a family call or public broadcast for an important event until it has been tested from separate networks.
          </p>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-md border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
          {error}
        </p>
      )}

      {mediaServerStatus === "unavailable" && (
        <p role="status" className="rounded-md border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
          Media server unavailable. Broadcast status cannot currently be verified.
          Check the MediaMTX connection and refresh status. Enabled streams are not
          automatically considered offline while the server is unreachable.
        </p>
      )}

      <section className="space-y-3 rounded-lg border border-cyan-300/20 bg-cyan-300/5 p-3">
        <div>
          <h4 className="text-sm font-semibold">Twitch and OneStream multistream</h4>
          <p className="text-xs text-slate-400">
            Connect your own creator accounts. Each destination has an independent relay switch for each broadcast.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-md border border-white/10 bg-black/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">Twitch</strong>
              <span className={integrations.twitch.connected || integrations.twitch.streamKeyConfigured ? "text-xs text-emerald-300" : "text-xs text-amber-200"}>
                {integrations.twitch.connected
                  ? `OAuth connected${integrations.twitch.login ? ` · @${integrations.twitch.login}` : ""}`
                  : integrations.twitch.streamKeyConfigured
                    ? "Manual key configured"
                    : "Not connected"}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {integrations.twitch.streamKeyConfigured
                ? "Manual stream key securely saved."
                : integrations.twitch.connected
                  ? integrations.twitch.streamKeyPermission
                    ? "Stream-key permission granted."
                    : "Reconnect Twitch and grant stream-key permission, or save a manual key."
                  : integrations.twitch.oauthConfigured
                    ? "Authorize Twitch or save a manual stream key."
                    : "Save a manual stream key, or ask an administrator to configure Twitch OAuth."}
            </p>
            <div className="space-y-2">
              <label className="block text-xs text-slate-300" htmlFor="manual-twitch-stream-key">
                Manual Twitch stream key
              </label>
              <input
                id="manual-twitch-stream-key"
                type="password"
                autoComplete="new-password"
                value={manualTwitchKey}
                onChange={(event) => setManualTwitchKey(event.target.value)}
                placeholder="Paste your Twitch stream key"
                className="w-full rounded border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
              />
              <button
                disabled={busy || !manualTwitchKey.trim()}
                onClick={() => void saveManualTwitchKey()}
                className="rounded bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"
              >
                {integrations.twitch.streamKeyConfigured ? "Update manual key" : "Save manual key"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy || !integrations.twitch.oauthConfigured}
                onClick={() => {
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- OAuth must use a full-page browser redirect.
                  window.location.assign("/api/studio/live/integrations/twitch/connect");
                }}
                className="rounded bg-purple-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                {integrations.twitch.connected
                  ? "Reconnect Twitch (OAuth)"
                  : integrations.twitch.oauthConfigured
                    ? "Connect Twitch (OAuth)"
                    : "OAuth unavailable"}
              </button>
              {integrations.twitch.connected && (
                <button
                  disabled={busy}
                  onClick={() => void disconnectIntegration("TWITCH")}
                  className="rounded border border-rose-400/30 px-3 py-2 text-xs text-rose-200 disabled:opacity-40"
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-white/10 bg-black/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">OneStream Live</strong>
              <span className={integrations.oneStream.connected ? "text-xs text-emerald-300" : "text-xs text-amber-200"}>
                {integrations.oneStream.connected ? "Connected" : "Not connected"}
              </span>
            </div>
            {integrations.oneStream.connected && (
              <p className="text-xs text-slate-400">
                Destination: {integrations.oneStream.label || "OneStream Live"}
              </p>
            )}
            <input
              value={oneStreamLabel}
              onChange={(event) => setOneStreamLabel(event.target.value)}
              maxLength={80}
              placeholder="Destination label"
              className="w-full rounded border border-white/10 bg-slate-950 px-2 py-2 text-xs"
            />
            <input
              type="url"
              value={oneStreamTarget}
              onChange={(event) => setOneStreamTarget(event.target.value)}
              placeholder="rtmp:// or rtmps:// destination URL"
              className="w-full rounded border border-white/10 bg-slate-950 px-2 py-2 text-xs"
            />
            <p className="text-[11px] text-slate-500">
              The destination URL is encrypted before storage. Do not enter your VIEWERS TUBE publishing URL here.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy || !oneStreamTarget.trim()}
                onClick={() => void saveOneStream()}
                className="rounded bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"
              >
                {integrations.oneStream.connected ? "Update destination" : "Connect OneStream"}
              </button>
              {integrations.oneStream.connected && (
                <button
                  disabled={busy}
                  onClick={() => void disconnectIntegration("ONESTREAM")}
                  className="rounded border border-rose-400/30 px-3 py-2 text-xs text-rose-200 disabled:opacity-40"
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Enabling a relay does not start your broadcast. Start publishing to VIEWERS TUBE first; each enabled destination is relayed independently.
        </p>
      </section>

      <section className="space-y-3 rounded-lg border border-white/10 bg-black/10 p-3">
        <div>
          <h4 className="text-sm font-semibold">Browser camera and microphone</h4>
          <p className="text-xs text-slate-400">Allow camera and microphone access when your browser asks.</p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-slate-300">
            Camera
            <select value={videoDevice} onChange={(e) => setVideoDevice(e.target.value)} className="w-full rounded-md border border-white/10 bg-slate-950 px-2 py-2">
              <option value="">Default camera</option>
              {devices.filter((d) => d.kind === "videoinput").map((d) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs text-slate-300">
            Microphone
            <select value={audioDevice} onChange={(e) => setAudioDevice(e.target.value)} className="w-full rounded-md border border-white/10 bg-slate-950 px-2 py-2">
              <option value="">Default microphone</option>
              {devices.filter((d) => d.kind === "audioinput").map((d) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || "Microphone"}</option>
              ))}
            </select>
          </label>
        </div>

        <video ref={previewRef} autoPlay muted playsInline className="aspect-video w-full max-w-xl rounded-lg bg-black object-contain" />

        <div className="flex flex-wrap gap-2">
          <button disabled={busy || !!publishingId} onClick={() => void startPreview()} className="rounded-md border border-white/20 px-3 py-2 text-xs disabled:opacity-50">
            {previewing ? "Restart camera preview" : "Start camera preview"}
          </button>
          {previewing && !publishingId && (
            <button onClick={stopLocalMedia} className="rounded-md border border-white/20 px-3 py-2 text-xs">
              Turn camera off
            </button>
          )}
          {publishingId && (
            <span className="rounded-md bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
              Browser publisher connected
            </span>
          )}
          {publishingId && recording && (
            <span className="rounded-md bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-200">
              Recording on this device
            </span>
          )}
        </div>
      </section>

      <form onSubmit={createStream} className="grid gap-2 rounded-lg border border-white/10 bg-black/10 p-3 md:grid-cols-5">
        <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Broadcast title" className="rounded-md border border-white/10 bg-slate-950 px-3 py-2 text-sm md:col-span-2" />
        <input maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" className="rounded-md border border-white/10 bg-slate-950 px-3 py-2 text-sm" />
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as "PUBLIC" | "PRIVATE")} className="rounded-md border border-white/10 bg-slate-950 px-3 py-2 text-sm">
          <option value="PUBLIC">Public — everyone can watch</option>
          <option value="PRIVATE">Private — restricted</option>
        </select>
        <button disabled={busy} className="rounded-md bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50">
          {visibility === "PRIVATE" ? "Create private stream" : "Create public stream"}
        </button>
      </form>

      {ingressDetails && (
        <div className="space-y-2 rounded-lg border border-emerald-300/25 bg-emerald-300/5 p-3">
          <p className="text-xs font-semibold text-emerald-200">Managed LiveKit RTMP / WHIP credentials</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-black/30 p-2 text-[11px] text-white">{ingressDetails}</pre>
          <button onClick={() => void copy(ingressDetails)} className="rounded border border-white/15 px-3 py-1.5 text-xs">Copy ingress details</button>
          <p className="text-[11px] text-slate-400">Treat stream keys as passwords. Copy them only into your trusted encoder.</p>
        </div>
      )}

      {created && (
        <div className="space-y-2 rounded-lg border border-cyan-300/25 bg-cyan-300/5 p-3">
          {created.publishUrl ? (
            <>
              <p className="text-xs font-semibold text-cyan-200">One-time OBS publishing URL</p>
              <code className="block break-all rounded bg-black/30 p-2 text-[11px] text-white">{created.publishUrl}</code>
              <button onClick={() => void copy(created.publishUrl)} className="rounded border border-white/15 px-3 py-1.5 text-xs">Copy OBS URL</button>
              <p className="text-[11px] text-slate-400">In OBS: Settings → Stream → Service: Custom. Paste the full URL as the server URL and leave Stream Key empty.</p>
            </>
          ) : (
            <p className="text-xs text-cyan-100">Browser publishing is available. OBS publishing has not been configured.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {created.playbackUrl && (
              <button onClick={() => void copy(created.playbackUrl)} className="rounded border border-white/15 px-3 py-1.5 text-xs">Copy HLS URL</button>
            )}
            {created.watchUrl && (
              <>
                <a href={created.watchUrl} target="_blank" rel="noreferrer" className="rounded border border-white/15 px-3 py-1.5 text-xs text-cyan-100">Open VIEWERS TUBE player</a>
                <button onClick={() => void copy(new URL(created.watchUrl, window.location.origin).toString())} className="rounded border border-white/15 px-3 py-1.5 text-xs">Copy watch link</button>
              </>
            )}
          </div>
          <p className="text-[11px] text-amber-200">{created.warning}</p>
        </div>
      )}

      <section className="space-y-3 rounded-lg border border-white/10 bg-black/10 p-4">
        <div>
          <h3 className="text-sm font-semibold">Private family access</h3>
          <p className="mt-1 text-xs text-slate-400">Create a private invitation link. Links expire after 24 hours.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={inviteStreamId}
            onChange={(event) => {
              const id = event.target.value;
              setInviteStreamId(id);
              setInviteUrl("");
              void loadInvites(id);
            }}
            className="min-w-48 rounded-md border border-white/15 bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">Choose private stream</option>
            {streams.filter((stream) => stream.visibility === "PRIVATE").map((stream) => (
              <option key={stream.id} value={stream.id}>{stream.title}</option>
            ))}
          </select>
          <input
            type="email"
            maxLength={254}
            value={inviteEmail}
            onChange={(event) => setInviteEmail(event.target.value)}
            placeholder="Invitee email (optional)"
            className="min-w-48 rounded-md border border-white/15 bg-slate-950 px-3 py-2 text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={inviteCanPublish} onChange={(event) => setInviteCanPublish(event.target.checked)} />
            Allow camera and microphone
          </label>
          <button type="button" disabled={!inviteStreamId || inviteBusy} onClick={() => void createFamilyInvite()} className="rounded-md bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50">
            {inviteBusy ? "Working…" : "Create invitation"}
          </button>
        </div>
        {inviteUrl ? (
          <div className="space-y-2 rounded border border-cyan-300/20 p-3">
            <p className="break-all text-xs text-cyan-100">{inviteUrl}</p>
            <button type="button" onClick={() => void copy(inviteUrl)} className="rounded border border-white/20 px-3 py-1.5 text-xs">Copy invitation link</button>
            <p className="text-[11px] text-amber-200">Copy this secret link now. The invitation token is shown only once.</p>
          </div>
        ) : null}
        {inviteStreamId ? (
          <div className="space-y-2">
            {invites.length ? invites.map((invite) => (
              <div key={invite.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-xs">
                <span className="text-slate-300">
                  {invite.invitedEmail || "Link invitation"} · {invite.canPublish ? "Can publish" : "Watch only"} · {invite.revokedAt ? "Revoked" : invite.acceptedAt ? "Accepted" : new Date(invite.expiresAt).getTime() < Date.now() ? "Expired" : "Pending"}
                </span>
                {!invite.revokedAt ? (
                  <button type="button" disabled={inviteBusy} onClick={() => void revokeFamilyInvite(invite.id)} className="text-rose-200 underline disabled:opacity-50">Revoke</button>
                ) : null}
              </div>
            )) : <p className="text-xs text-slate-500">No invitations found for this stream.</p>}
          </div>
        ) : null}
      </section>

      <div className="overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="bg-white/5 text-slate-400">
            <tr>
              <th className="px-3 py-2">Broadcast</th>
              <th className="px-3 py-2">Visibility</th>
              <th className="px-3 py-2">Actual status</th>
              <th className="px-3 py-2">Playback</th>
              <th className="px-3 py-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="px-3 py-5 text-center text-slate-400">Loading…</td></tr>
            ) : streams.length === 0 ? (
              <tr><td colSpan={5} className="px-3 py-5 text-center text-slate-400">No live streams created yet.</td></tr>
            ) : streams.map((stream) => (
              <tr key={stream.id} className="border-t border-white/10">
                <td className="px-3 py-2">
                  <span className="font-medium text-white">{stream.title}</span>
                  <span className="mt-0.5 block font-mono text-[10px] text-slate-500">{stream.streamPath}</span>
                  <a
                    href={`/watch?provider=viewers_tube_live&id=${encodeURIComponent(stream.id)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[10px] text-cyan-200 underline"
                  >
                    Open VIEWERS TUBE player
                  </a>
                </td>
                <td className="px-3 py-2 text-slate-300">{stream.visibility === "PRIVATE" ? "Private" : "Public"}</td>
                <td className="px-3 py-2">
                  {stream.isLive ? (
                    <span className="font-semibold text-rose-300">LIVE</span>
                  ) : !stream.enabled ? (
                    <span className="text-slate-500">Stopped</span>
                  ) : mediaServerStatus === "unavailable" ? (
                    <span className="text-amber-200">Media server unavailable</span>
                  ) : (
                    <span className="text-amber-200">Waiting for publisher</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <button disabled={!stream.playbackUrl} onClick={() => void copy(stream.playbackUrl)} className="text-cyan-200 underline disabled:opacity-40">{stream.playbackUrl ? "Copy HLS URL" : "HLS endpoint not configured"}</button>
                </td>
                <td className="space-x-2 px-3 py-2">
                  {stream.enabled && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => void provisionManagedIngress(stream)}
                        className="rounded border border-emerald-300/30 px-2 py-1 text-emerald-200 disabled:opacity-50"
                      >
                        Provision RTMP / WHIP
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => void toggleHls(stream)}
                        className="rounded border border-cyan-300/30 px-2 py-1 text-cyan-200 disabled:opacity-50"
                      >
                        {stream.hlsEnabled ? "Stop HLS" : "Enable HLS"}
                      </button>
                      <button
                        disabled={busy || (!!publishingId && publishingId !== stream.id)}
                        onClick={() => void startBrowserLive(stream)}
                        className="rounded bg-cyan-300 px-2 py-1 text-slate-950 disabled:opacity-50"
                      >
                        {publishingId === stream.id ? "Browser LIVE" : "Start browser live"}
                      </button>
                      <button disabled={busy} onClick={() => void stopStream(stream)} className="rounded border border-rose-400/30 px-2 py-1 text-rose-200 disabled:opacity-50">
                        Stop
                      </button>
                    </>
                  )}
                  {!stream.enabled && !stream.isLive && (
                    <button
                      disabled={busy}
                      onClick={() => void deleteStream(stream)}
                      className="ml-2 rounded border border-rose-400/30 px-2 py-1 text-rose-200 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  )}
                  {stream.enabled && (
                    <div className="mt-2 grid gap-1">
                      {(["TWITCH", "ONESTREAM"] as const).map((destination) => {
                        const relay = relayStates[`${stream.id}:${destination}`];
                        const connected = destination === "TWITCH"
                          ? integrations.twitch.streamKeyConfigured ||
                            (integrations.twitch.connected &&
                              integrations.twitch.streamKeyPermission &&
                              integrations.twitch.oauthConfigured)
                          : integrations.oneStream.connected && integrations.oneStream.enabled;
                        return (
                          <div key={destination} className="flex flex-wrap items-center gap-2">
                            <button
                              disabled={busy || !connected}
                              onClick={() => void toggleRelay(stream, destination, !relay?.enabled)}
                              className="rounded border border-white/15 px-2 py-1 text-[10px] text-cyan-100 disabled:opacity-40"
                              title={!connected ? `${destination} is not ready or connected` : "Change this destination only"}
                            >
                              {destination === "TWITCH" ? "Twitch" : "OneStream"}:{" "}
                              {relay?.enabled ? "Disable relay" : "Enable relay"}
                            </button>
                            <span className="text-[10px] text-slate-400">
                              {relay?.status || "IDLE"}
                            </span>
                            {relay?.lastError && (
                              <span className="max-w-[220px] break-words text-[10px] text-amber-200">
                                {relay.lastError}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        Browser camera publishing requires a configured public HTTPS WHIP endpoint. OBS publishing requires a configured public RTMP(S) endpoint.
      </p>
    </div>
  );
}
