"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

type Message = { role: "user" | "assistant"; text: string };

type SpeechRecognitionAlternativeLike = { transcript?: string };
type SpeechRecognitionResultLike = ArrayLike<SpeechRecognitionAlternativeLike>;
type SpeechRecognitionResultEventLike = {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
};
type SpeechRecognitionErrorEventLike = { error: string };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
};
type SpeechRecognitionOptions = { langs: string[]; processLocally: boolean };
type SpeechRecognitionConstructor = {
  new (): SpeechRecognitionLike;
  available?: (options: SpeechRecognitionOptions) => Promise<string>;
  install?: (options: SpeechRecognitionOptions) => Promise<boolean>;
};
type NativeVideo = {
  id: string; title: string; creator: string; category?: string;
};
type ExternalVideo = {
  id: string; title: string; creator: string; provider: string;
  thumbnail?: string; url?: string;
};

export function AdnanAIAssistant() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      text: "Welcome to Viewers Tube! I am Adnan Sajjad's AI Assistant. How can I help you?",
    },
  ]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const firefoxRecorderRef = useRef<MediaRecorder | null>(null);
  const firefoxAudioContextRef = useRef<AudioContext | null>(null);
  const firefoxAnimationFrameRef = useRef<number | null>(null);
  const recognitionStartingRef = useRef(false);
  const listeningRef = useRef(false);
  const handsFreeRef = useRef(false);
  const speakingRef = useRef(false);
  const speechGenerationRef = useRef(0);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const restartTimerRef = useRef<number | null>(null);
  const recognitionWatchdogRef = useRef<number | null>(null);
  const messagesRef = useRef<Message[]>(messages);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastNativeVideoIdRef = useRef("");
  const lastExternalSearchResultsRef = useRef<ExternalVideo[]>([]);

  useEffect(() => {
    const existingPlayer = document.querySelector<HTMLElement>("[data-viewers-tube-video-id]");
    const existingVideoId = existingPlayer?.dataset.viewersTubeVideoId;
    if (existingVideoId) lastNativeVideoIdRef.current = existingVideoId;

    const handleNativePlayerActive = (event: Event) => {
      const detail = (event as CustomEvent<{ videoId?: string }>).detail;
      if (typeof detail?.videoId === "string" && detail.videoId) {
        lastNativeVideoIdRef.current = detail.videoId;
      }
    };
    window.addEventListener("viewers-tube:native-player-active", handleNativePlayerActive);
    return () => window.removeEventListener(
      "viewers-tube:native-player-active",
      handleNativePlayerActive
    );
  }, []);

  useEffect(() => {
    messagesRef.current = messages;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      handsFreeRef.current = false;
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      if (recognitionWatchdogRef.current !== null) {
        window.clearTimeout(recognitionWatchdogRef.current);
        recognitionWatchdogRef.current = null;
      }
      recognitionRef.current?.abort?.();
      cancelFirefoxRecording();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  function addMessage(message: Message) {
    messagesRef.current = [...messagesRef.current, message];
    setMessages(messagesRef.current);
  }

  function scheduleListening(delay = 700) {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
    }

    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;

      if (
        mountedRef.current &&
        handsFreeRef.current &&
        !busyRef.current &&
        !speakingRef.current &&
        !listeningRef.current
      ) {
        startListening();
      }
    }, delay);
  }


  function cancelFirefoxRecording() {
    const recorder = firefoxRecorderRef.current;
    firefoxRecorderRef.current = null;

    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {}
    }

    if (firefoxAnimationFrameRef.current !== null) {
      window.cancelAnimationFrame(firefoxAnimationFrameRef.current);
      firefoxAnimationFrameRef.current = null;
    }

    const audioContext = firefoxAudioContextRef.current;
    firefoxAudioContextRef.current = null;
    if (audioContext && audioContext.state !== "closed") {
      void audioContext.close().catch(() => {});
    }

    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
    microphoneStreamRef.current = null;
    recognitionStartingRef.current = false;
    listeningRef.current = false;
  }

  async function startFirefoxRecording() {
    if (
      !handsFreeRef.current ||
      !mountedRef.current ||
      listeningRef.current ||
      speakingRef.current ||
      busyRef.current ||
      recognitionStartingRef.current
    ) return;

    recognitionStartingRef.current = true;
    let audioContext: AudioContext | null = null;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      microphoneStreamRef.current = stream;

      if (!mountedRef.current || !handsFreeRef.current) {
        cancelFirefoxRecording();
        return;
      }

      if (!stream.getAudioTracks().length) {
        throw new Error("No microphone audio track was available.");
      }

      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus"
      ].find((type) => MediaRecorder.isTypeSupported(type));

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );
      const chunks: BlobPart[] = [];

      audioContext = new AudioContext();
      firefoxAudioContextRef.current = audioContext;
      if (audioContext.state === "suspended") {
        await audioContext.resume();
      }

      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      const samples = new Uint8Array(analyser.fftSize);
      let speechDetected = false;
      let lastSoundAt = 0;
      const startedAt = performance.now();

      firefoxRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };

      recorder.onstop = async () => {
        if (firefoxAnimationFrameRef.current !== null) {
          window.cancelAnimationFrame(firefoxAnimationFrameRef.current);
          firefoxAnimationFrameRef.current = null;
        }

        if (firefoxRecorderRef.current === recorder) {
          firefoxRecorderRef.current = null;
        }

        microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
        microphoneStreamRef.current = null;

        const contextToClose = firefoxAudioContextRef.current;
        firefoxAudioContextRef.current = null;
        if (contextToClose && contextToClose.state !== "closed") {
          void contextToClose.close().catch(() => {});
        }

        recognitionStartingRef.current = false;
        listeningRef.current = false;
        if (mountedRef.current) setListening(false);

        if (!mountedRef.current || !handsFreeRef.current) return;

        if (!speechDetected) {
          setError("I couldn't hear speech. Please speak clearly and try again.");
          scheduleListening(1000);
          return;
        }

        const blob = new Blob(chunks, {
          type: recorder.mimeType || "audio/webm"
        });

        if (blob.size < 1000) {
          setError("The microphone recording was too short. Please try again.");
          scheduleListening(1000);
          return;
        }

        try {
          setError("Transcribing your speech...");

          const response = await fetch("/api/assistant/transcribe", {
            method: "POST",
            headers: {
              "Content-Type": blob.type || "audio/webm"
            },
            body: blob
          });

          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.error || "Speech transcription failed.");
          }

          const transcript = String(data.text || "").trim();
          if (!transcript) {
            throw new Error("No speech was detected in the recording.");
          }

          if (mountedRef.current && handsFreeRef.current) {
            void sendMessage(transcript);
          }
        } catch (error) {
          if (!mountedRef.current || !handsFreeRef.current) return;
          setError(
            error instanceof Error
              ? error.message
              : "Unable to transcribe your speech."
          );
          scheduleListening(1200);
        }
      };

      recorder.onerror = () => {
        if (mountedRef.current) {
          setError("Firefox encountered a microphone recording error.");
        }
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          cancelFirefoxRecording();
          if (mountedRef.current && handsFreeRef.current) {
            scheduleListening(1200);
          }
        }
      };

      recorder.start(250);
      recognitionStartingRef.current = false;
      listeningRef.current = true;
      setListening(true);
      setError("");

      const detectSpeech = () => {
        if (
          firefoxRecorderRef.current !== recorder ||
          recorder.state !== "recording" ||
          !handsFreeRef.current
        ) return;

        analyser.getByteTimeDomainData(samples);
        let sum = 0;

        for (let i = 0; i < samples.length; i++) {
          const sample = (samples[i] - 128) / 128;
          sum += sample * sample;
        }

        const rms = Math.sqrt(sum / samples.length);
        const now = performance.now();

        if (rms > 0.022) {
          speechDetected = true;
          lastSoundAt = now;
        }

        const silenceAfterSpeech = speechDetected && now - lastSoundAt > 1200;
        const maximumDuration = now - startedAt > 15000;

        if (silenceAfterSpeech || maximumDuration) {
          try {
            recorder.stop();
          } catch {
            cancelFirefoxRecording();
          }
          return;
        }

        firefoxAnimationFrameRef.current =
          window.requestAnimationFrame(detectSpeech);
      };

      firefoxAnimationFrameRef.current =
        window.requestAnimationFrame(detectSpeech);

    } catch (error) {
      cancelFirefoxRecording();

      const errorName =
        error instanceof DOMException ? error.name :
        error instanceof Error ? error.name : "";

      const permanentError = [
        "NotAllowedError",
        "PermissionDeniedError",
        "SecurityError",
        "NotFoundError",
        "DevicesNotFoundError"
      ].includes(errorName);

      if (mountedRef.current) {
        setListening(false);

        if (permanentError) {
          handsFreeRef.current = false;
          setHandsFree(false);

          if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
            setError("No microphone found. Connect a microphone and enable hands-free again.");
          } else if (errorName === "SecurityError") {
            setError("Microphone access requires a secure connection, such as HTTPS or localhost.");
          } else {
            setError("Microphone access was denied. Allow microphone permission in Firefox site settings, then enable hands-free again.");
          }
        } else {
          setError(
            error instanceof Error
              ? error.message
              : "Could not access the Firefox microphone."
          );
        }
      }

      if (mountedRef.current && handsFreeRef.current && !permanentError) {
        scheduleListening(1500);
      }
    }
  }

  async function startListening() {
    if (
      !handsFreeRef.current ||
      listeningRef.current ||
      speakingRef.current ||
      busyRef.current ||
      recognitionStartingRef.current
    ) return;

    if (/Firefox\//.test(navigator.userAgent)) {
      void startFirefoxRecording();
      return;
    }

    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      setError("Speech recognition is not supported by this browser. Try a browser with Web Speech API support.");
      return;
    }

    recognitionStartingRef.current = true;

    try {
      const isFirefox = /Firefox\//.test(navigator.userAgent);
      const supportsLocalModel =
        isFirefox &&
        typeof Recognition.available === "function" &&
        typeof Recognition.install === "function";

      let useLocalModel = false;

      if (supportsLocalModel) {
        const options = { langs: ["en-US"], processLocally: true };

        try {
          const availability = await Recognition.available!(options);

          if (!mountedRef.current || !handsFreeRef.current) {
            recognitionStartingRef.current = false;
            return;
          }

          if (availability === "available") {
            useLocalModel = true;
          } else {
            setError(
              "Preparing Firefox speech recognition. Trying the installed local model, with browser recognition as fallback."
            );

            try {
              const installed = await Recognition.install!(options);
              if (installed) {
                const checked = await Recognition.available!(options);
                useLocalModel = checked === "available";
              }
            } catch {
              // Continue with the browser's standard recognition mode.
            }
          }
        } catch {
          // Firefox model checks can fail independently of microphone recognition.
          // Do not disable hands-free mode; try standard recognition instead.
          useLocalModel = false;
        }
      }

      if (!mountedRef.current || !handsFreeRef.current) {
        recognitionStartingRef.current = false;
        return;
      }

      // Firefox 160+ supports supplying an explicit live audio track.
      // This avoids relying on Firefox's internal microphone acquisition path.
      if (isFirefox) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });

        if (!mountedRef.current || !handsFreeRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          recognitionStartingRef.current = false;
          return;
        }

        microphoneStreamRef.current = stream;
        if (!stream.getAudioTracks().length) {
          throw new Error("Firefox opened the microphone but supplied no audio track.");
        }
      }

      const recognition = new Recognition();
      if (useLocalModel) recognition.processLocally = true;
      let resultHandled = false;

      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognitionRef.current = recognition;

      recognition.onstart = () => {
        recognitionStartingRef.current = false;
        listeningRef.current = true;

        if (mountedRef.current) {
          setListening(true);
          setError("");
        }

        if (recognitionWatchdogRef.current !== null) {
          window.clearTimeout(recognitionWatchdogRef.current);
        }
        recognitionWatchdogRef.current = window.setTimeout(() => {
          if (recognitionRef.current !== recognition || !handsFreeRef.current) return;

          if (mountedRef.current) {
            setError("Listening timed out without a speech result. Restarting the microphone...");
          }

          try {
            recognition.abort?.();
          } catch {}

          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
            listeningRef.current = false;
            recognitionStartingRef.current = false;
            if (mountedRef.current) setListening(false);
            scheduleListening(800);
          }
        }, 20000);
      };

      recognition.onresult = (event: SpeechRecognitionResultEventLike) => {
        if (
          resultHandled ||
          !handsFreeRef.current ||
          busyRef.current
        ) return;

        const transcript =
          event.results?.[event.resultIndex ?? 0]?.[0]?.transcript?.trim();

        if (!transcript) return;

        if (recognitionWatchdogRef.current !== null) {
          window.clearTimeout(recognitionWatchdogRef.current);
          recognitionWatchdogRef.current = null;
        }

        resultHandled = true;

        try {
          recognition.stop();
        } catch {}

        void sendMessage(transcript);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (recognitionWatchdogRef.current !== null) {
          window.clearTimeout(recognitionWatchdogRef.current);
          recognitionWatchdogRef.current = null;
        }
        recognitionStartingRef.current = false;
        listeningRef.current = false;

        microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
        microphoneStreamRef.current = null;

        if (!mountedRef.current) return;

        setListening(false);

        if (event.error === "not-allowed") {
          handsFreeRef.current = false;
          setHandsFree(false);
          setError("Microphone access was denied. Allow microphone access in your browser settings.");
        } else if (event.error === "audio-capture") {
          handsFreeRef.current = false;
          setHandsFree(false);
          setError("No microphone audio was detected. Check your microphone and browser permissions.");
        } else if (event.error === "service-not-allowed") {
          handsFreeRef.current = false;
          setHandsFree(false);
          setError("Firefox could not start local speech recognition. Check AI Controls and approve the English speech model download.");
        } else if (
          event.error !== "no-speech" &&
          event.error !== "aborted"
        ) {
          setError("Microphone recognition issue: " + event.error);
        }
      };

      recognition.onend = () => {
        if (recognitionWatchdogRef.current !== null) {
          window.clearTimeout(recognitionWatchdogRef.current);
          recognitionWatchdogRef.current = null;
        }
        recognitionStartingRef.current = false;
        listeningRef.current = false;

        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }

        microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
        microphoneStreamRef.current = null;

        if (mountedRef.current) setListening(false);

        if (
          mountedRef.current &&
          handsFreeRef.current &&
          !busyRef.current &&
          !speakingRef.current
        ) {
          scheduleListening(700);
        }
      };

      if (isFirefox) {
        const audioTrack = microphoneStreamRef.current?.getAudioTracks()[0];
        if (!audioTrack || audioTrack.readyState !== "live") {
          throw new Error("Firefox microphone audio track is not live.");
        }
        recognition.start(audioTrack);
      } else {
        recognition.start();
      }
    } catch (error) {
      microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
      microphoneStreamRef.current = null;
      if (recognitionWatchdogRef.current !== null) {
        window.clearTimeout(recognitionWatchdogRef.current);
        recognitionWatchdogRef.current = null;
      }
      recognitionStartingRef.current = false;
      listeningRef.current = false;

      if (recognitionRef.current) {
        recognitionRef.current = null;
      }

      if (mountedRef.current) {
        setListening(false);
        setError(
          error instanceof Error
            ? error.message
            : "Could not start microphone recognition. Check microphone permissions and try again."
        );
      }
    }
  }

  function speak(text: string) {
    if (!("speechSynthesis" in window)) {
      speakingRef.current = false;
      setError("Speech output is not supported by this browser.");

      if (handsFreeRef.current) scheduleListening(600);
      return;
    }

    // Invalidate callbacks belonging to any previous utterance.
    const generation = ++speechGenerationRef.current;

    window.speechSynthesis.cancel();
    speakingRef.current = true;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.95;
    utterance.pitch = 1;

    const finishSpeech = () => {
      if (generation !== speechGenerationRef.current) return;

      speakingRef.current = false;

      if (handsFreeRef.current && mountedRef.current) {
        scheduleListening(800);
      }
    };

    utterance.onend = finishSpeech;
    utterance.onerror = finishSpeech;

    window.speechSynthesis.speak(utterance);
  }

  async function sendMessage(rawText: string) {
    const question = rawText.trim();
    if (!question || busyRef.current) return;

    setError("");
    const history = [
      ...messagesRef.current,
      { role: "user" as const, text: question },
    ];

    messagesRef.current = history;
    setMessages(history);
    setInput("");
    busyRef.current = true;
    setBusy(true);

    try {
      const response = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "The AI request failed.");
      }

      let answer = String(data.answer || "").trim();
      const actionFeedback: string[] = [];
      if (!answer) throw new Error("The AI returned an empty reply.");

      // Client-side allowlist: the AI cannot navigate to arbitrary URLs.
      const allowedRoutes = new Set([
        "/", "/about", "/account", "/account/termination-appeal",
        "/admin", "/admin/admin-identity-recovery", "/admin/ai-knowledge",
        "/admin/creators", "/admin/creators/terminations", "/admin/engineering",
        "/ai-command-centre", "/bookmarks",
        "/bookmarks?collection=Watch%20later",
        "/bookmarks?collection=Favorites",
        "/contact", "/creator-guidelines",
        "/creator/creator-identity-recovery", "/history",
        "/login", "/signup", "/notifications", "/privacy", "/terms",
        "/studio", "/studio/live", "/studio/live/agents",
        "/studio/analytics", "/studio/comments", "/studio/collaborations",
        "/studio/promotions", "/studio/playlists", "/studio/podcasts",
        "/studio/settings", "/studio/shorts", "/studio/posts",
        "/studio/ideas", "/studio/videos", "/studio#studio-upload",
        "/repair-centre", "/watch",
        "/#discover", "/#trending", "/#native-library"
      ]);

      const actions = Array.isArray(data.actions) ? data.actions : [];
      const allowedPlayerCommands = new Set([
        "play", "pause", "seek-forward", "seek-back",
        "volume-up", "volume-down", "mute", "unmute",
        "fullscreen", "speed-up", "speed-down"
      ]);

      for (const action of actions) {
        if (
          action &&
          action.type === "navigate" &&
          typeof action.path === "string" &&
          allowedRoutes.has(action.path)
        ) {
          router.push(action.path);
        } else if (
          action &&
          action.type === "native-library-control" &&
          ["list", "first", "next", "previous", "select"].includes(action.command)
        ) {
          const libraryResponse = await fetch("/api/videos/library", {
            cache: "no-store",
            credentials: "same-origin"
          });
          const libraryData = await libraryResponse.json().catch(() => null);
          if (!libraryResponse.ok || !Array.isArray(libraryData?.items)) {
            throw new Error(libraryData?.error || "The Viewers Tube Original Library could not be loaded.");
          }

          const nativeVideos = (libraryData.items as unknown[]).filter(
            (video): video is NativeVideo =>
              typeof video === "object" && video !== null &&
              "id" in video && typeof video.id === "string" &&
              "title" in video && typeof video.title === "string" &&
              "creator" in video && typeof video.creator === "string"
          );
          if (!nativeVideos.length) {
            actionFeedback.push("The current public Viewers Tube Original Library contains no playable videos.");
            continue;
          }

          if (action.command === "list") {
            const musicOnly = String(action.query || "").toLowerCase() === "music";
            const listedVideos = musicOnly
              ? nativeVideos.filter((video: NativeVideo) =>
                  /\b(music|song|songs|audio)\b/i.test(
                    `${video.title || ""} ${video.category || ""}`
                  )
                )
              : nativeVideos;

            if (!listedVideos.length) {
              actionFeedback.push(
                musicOnly
                  ? "I couldn't find music videos in the current public Original Library."
                  : "The current public Original Library has no videos to list."
              );
            } else {
              actionFeedback.push(
                `${musicOnly ? "Available native music" : "Current public Original Library"} (${listedVideos.length}):\n` +
                listedVideos.slice(0, 25).map((video: NativeVideo, index: number) =>
                  `${index + 1}. ${video.title} — ${video.creator}`
                ).join("\n") +
                (listedVideos.length > 25 ? `\nShowing 25 of ${listedVideos.length}.` : "") +
                (musicOnly ? "\nTell me the song title or creator you want to play." : "")
              );
            }
            continue;
          }

          let targetIndex = 0;
          const currentId = lastNativeVideoIdRef.current ||
            (typeof window !== "undefined"
              ? new URLSearchParams(window.location.search).get("id") ||
                document.querySelector<HTMLElement>("[data-viewers-tube-video-id]")?.dataset.viewersTubeVideoId ||
                ""
              : "");
          const currentIndex = nativeVideos.findIndex((video: NativeVideo) => video.id === currentId);

          if (action.command === "next") {
            targetIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % nativeVideos.length;
          } else if (action.command === "previous") {
            targetIndex = currentIndex < 0
              ? nativeVideos.length - 1
              : (currentIndex - 1 + nativeVideos.length) % nativeVideos.length;
          } else if (action.command === "select") {
            const query = String(action.query || "").replace(/\b(any|the|a)\b/gi, " ").trim().toLocaleLowerCase();
            if (!query) {
              actionFeedback.push("Please provide a native video title or creator name.");
              continue;
            }
            const matches = nativeVideos
              .map((video: NativeVideo, index: number) => ({ video, index }))
              .filter(({ video }: { video: NativeVideo; index: number }) =>
                String(video.title || "").toLocaleLowerCase().includes(query) ||
                String(video.creator || "").toLocaleLowerCase().includes(query) ||
                String(video.category || "").toLocaleLowerCase().includes(query)
              );
            if (!matches.length) {
              actionFeedback.push(query === "music"
                ? "I couldn't find any music videos in the current public Original Library."
                : `I couldn't find "${action.query}" in the current public Original Library.`);
              continue;
            }
            const musicMatches = query === "music"
              ? matches.filter(({ video }: { video: NativeVideo; index: number }) =>
                  /\b(music|song|songs|audio)\b/i.test(String(video.category || "")) ||
                  /\b(music|song|songs|audio)\b/i.test(String(video.title || ""))
                )
              : [];

            if (query === "music") {
              if (!musicMatches.length) {
                actionFeedback.push("I couldn't find music videos by title or category in the current public Original Library.");
                continue;
              }
              targetIndex = musicMatches[0].index;
            } else {
              const exactCreatorMatches = matches.filter(({ video }: { video: NativeVideo; index: number }) =>
                String(video.creator || "").toLocaleLowerCase() === query
              );
              if (matches.length > 1 && exactCreatorMatches.length !== 1 && exactCreatorMatches.length !== matches.length) {
                actionFeedback.push(
                  `I found several matching native videos. Please choose a title:\n` +
                  matches.slice(0, 10).map(({ video }: { video: NativeVideo; index: number }) =>
                    `• ${video.title} — ${video.creator}`
                  ).join("\n")
                );
                continue;
              }
              targetIndex = (exactCreatorMatches.length ? exactCreatorMatches[0] : matches[0]).index;
            }
          }

          const selected = nativeVideos[targetIndex];
          lastNativeVideoIdRef.current = selected.id;
          const watchParams = new URLSearchParams({
            provider: "viewers_tube",
            id: selected.id,
            title: selected.title,
            creator: selected.creator,
            autoplay: "1"
          });
          router.push(`/watch?${watchParams.toString()}`);
          actionFeedback.push(
            `Opening "${selected.title}" by ${selected.creator} in the Viewers Tube native player. Playback is requested; your browser may require a tap to start.`
          );
        } else if (
          action &&
          action.type === "external-video-search" &&
          typeof action.query === "string" &&
          ["All platforms", "YouTube", "Vimeo", "Dailymotion"].includes(action.provider)
        ) {
          const params = new URLSearchParams({
            q: action.query,
            provider: action.provider
          });
          const searchResponse = await fetch(`/api/search?${params.toString()}`, {
            cache: "no-store",
            credentials: "same-origin"
          });
          const searchData = await searchResponse.json().catch(() => null);
          if (!searchResponse.ok) {
            throw new Error(searchData?.error || "External video search failed.");
          }
          const results: unknown[] = Array.isArray(searchData?.items)
            ? searchData.items
            : [];
          lastExternalSearchResultsRef.current = results.filter(
            (item): item is ExternalVideo =>
              typeof item === "object" && item !== null &&
              "id" in item && typeof item.id === "string" &&
              "title" in item && typeof item.title === "string" &&
              "creator" in item && typeof item.creator === "string" &&
              "provider" in item && typeof item.provider === "string"
          ).slice(0, 30);
          if (!lastExternalSearchResultsRef.current.length) {
            actionFeedback.push(
              searchData?.warning
                ? `No videos were returned. Search warning: ${searchData.warning}`
                : "No matching videos were returned by the selected video platforms."
            );
          } else {
            actionFeedback.push(
              `Live search results (${lastExternalSearchResultsRef.current.length}):\n` +
              lastExternalSearchResultsRef.current.slice(0, 10).map((video, index) =>
                `${index + 1}. ${video.title} — ${video.creator} (${video.provider})`
              ).join("\n") +
              "\nSay “play result 1” (or another result number) to open a result."
            );
          }
        } else if (
          action &&
          action.type === "external-video-select" &&
          Number.isInteger(action.index) &&
          action.index > 0
        ) {
          const selected = lastExternalSearchResultsRef.current[action.index - 1];
          if (!selected) {
            actionFeedback.push("There is no matching recent search result. Search for videos first.");
            continue;
          }
          const watchParams = new URLSearchParams({
            provider: selected.provider,
            id: selected.id,
            title: selected.title,
            creator: selected.creator
          });
          router.push(`/watch?${watchParams.toString()}`);
          actionFeedback.push(`Opening "${selected.title}" by ${selected.creator} in the official ${selected.provider} player.`);
        } else if (
          action &&
          action.type === "player-control" &&
          typeof action.command === "string" &&
          allowedPlayerCommands.has(action.command)
        ) {
          const result = await new Promise<string>((resolve) => {
            let settled = false;
            const finish = (message: string) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timeout);
              resolve(message);
            };
            const timeout = window.setTimeout(() => {
              finish("No active Viewers Tube native player responded. Open a native video first, then try that player command again.");
            }, 2500);
            const detail: {
              command: string;
              response: string;
              resolve: (message: string) => void;
            } = {
              command: action.command,
              response: "",
              resolve: finish
            };
            window.dispatchEvent(new CustomEvent("viewers-tube:player-command", { detail }));
          });
          actionFeedback.push(result);
        }
      }

      if (actionFeedback.length) answer = `${answer}\n\n${actionFeedback.join("\n\n")}`;

      const updated = [...history, { role: "assistant" as const, text: answer }];
      messagesRef.current = updated;
      setMessages(updated);
      speak(answer);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to contact the AI service.";
      setError(message);
      addMessage({
        role: "assistant",
        text: message,
      });
      if (handsFreeRef.current) speak(message);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);

      // If speech is still playing, its completion handler resumes listening.
      if (handsFreeRef.current && !speakingRef.current) {
        scheduleListening(600);
      }
    }
  }

  function toggleHandsFree() {
    const next = !handsFreeRef.current;

    handsFreeRef.current = next;
    setHandsFree(next);
    setError("");

    if (next) {
      setOpen(true);

      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }

      // Start directly from the user's click to preserve microphone permission.
      startListening();
    } else {
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }

      recognitionStartingRef.current = false;
      listeningRef.current = false;

      if (recognitionWatchdogRef.current !== null) {
        window.clearTimeout(recognitionWatchdogRef.current);
        recognitionWatchdogRef.current = null;
      }

      try {
        recognitionRef.current?.abort?.();
      } catch {}

      cancelFirefoxRecording();
      recognitionRef.current = null;

      window.speechSynthesis?.cancel();
      speechGenerationRef.current += 1;
      speakingRef.current = false;

      setListening(false);
    }
  }

  function stopSpeech() {
    speechGenerationRef.current += 1;
    window.speechSynthesis?.cancel();
    speakingRef.current = false;

    if (handsFreeRef.current && mountedRef.current) {
      scheduleListening(500);
    }
  }

  const lastAssistantMessage = [...messages]
    .reverse()
    .find((message) => message.role === "assistant");

  return (
    <div
      className="z-[75] font-sans lg:z-[1100]"
      style={{
        position: "fixed",
        inset: "auto",
        right: "1rem",
        bottom: "1rem",
        width: "max-content",
        height: "auto",
        maxWidth: "calc(100vw - 2rem)",
      }}
    >
      {open && (
        <section
          aria-label="Adnan Sajjad AI Assistant"
          className="vt-adnan-panel absolute bottom-full right-0 mb-3 flex h-[min(720px,78dvh)] w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-blue-400/40 bg-slate-950 text-white shadow-2xl lg:bottom-0 lg:right-full lg:mb-0 lg:mr-3 lg:h-[min(720px,84dvh)] lg:w-[min(420px,calc(100vw-280px))]"
        >
          <header className="vt-adnan-header flex shrink-0 items-center gap-3 border-b border-white/10 bg-slate-900 p-3 sm:p-4">
            <Image
              src="/assistant/adnan-sajjad-avatar.webp"
              alt="Adnan Sajjad"
              width={76}
              height={96}
              className="vt-adnan-avatar h-24 w-[76px] shrink-0 rounded-xl border border-blue-400/50 bg-slate-800 object-contain"
             unoptimized/>
            <div className="min-w-0 flex-1">
              <strong className="block text-sm sm:text-base">Adnan Sajjad AI Assistant</strong>
              <span className="vt-adnan-status mt-1 inline-flex items-center text-xs text-emerald-400">Viewers Tube Assistant</span>
              <span className="mt-2 block text-xs text-slate-300">
                {busy
                  ? "Thinking..."
                  : listening
                    ? "Listening to you..."
                    : speakingRef.current
                      ? "Speaking..."
                      : handsFree
                        ? "Voice conversation active"
                        : "Ready to help"}
              </span>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="self-start rounded-lg px-3 py-2 hover:bg-white/10"
            >
              ✕
            </button>
          </header>

          <div
            ref={scrollRef}
            className="vt-adnan-messages min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4"
            aria-live="polite"
          >
            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex items-end gap-2 ${
                  message.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {message.role === "assistant" && (
                  <Image
                    src="/assistant/adnan-sajjad-avatar.webp"
                    alt="Adnan"
                    width={40}
                    height={44}
                    className="h-11 w-10 shrink-0 rounded-lg border border-white/10 bg-slate-800 object-contain"
                   unoptimized/>
                )}
                <div
                  className={`vt-adnan-bubble max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    message.role === "user"
                      ? "rounded-br-sm bg-blue-700"
                      : "rounded-bl-sm bg-slate-800"
                  }`}
                >
                  {message.text}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-blue-400" />
                Adnan AI is preparing a reply...
              </div>
            )}
          </div>

          <div className="vt-adnan-footer shrink-0 border-t border-white/10 bg-slate-950 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap gap-2">
              <button
                onClick={toggleHandsFree}
                className={`rounded-lg px-3 py-2 text-xs font-semibold sm:text-sm ${
                  handsFree
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-slate-800 hover:bg-slate-700"
                }`}
              >
                {handsFree ? "■ Stop hands-free" : "🎧 Hands-free"}
              </button>

              <button
                onClick={startListening}
                disabled={listening || busy}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs hover:bg-slate-700 disabled:opacity-50 sm:text-sm"
              >
                {listening ? "Listening…" : "🎙 Speak"}
              </button>

              <button
                onClick={() => lastAssistantMessage && speak(lastAssistantMessage.text)}
                disabled={!lastAssistantMessage}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs hover:bg-slate-700 disabled:opacity-50 sm:text-sm"
              >
                🔊 Replay reply
              </button>

              <button
                onClick={stopSpeech}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs hover:bg-slate-700 sm:text-sm"
              >
                Stop audio
              </button>
            </div>

            {error && (
              <p role="alert" className="mb-2 break-words text-xs text-amber-300">
                {error}
              </p>
            )}

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void sendMessage(input);
              }}
              className="flex gap-2"
            >
              <input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Message Adnan AI..."
                aria-label="Type your message"
                className="min-w-0 flex-1 rounded-xl border border-white/20 bg-slate-900 px-3 py-3 text-sm outline-none focus:border-blue-400"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="rounded-xl bg-blue-600 px-4 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50"
              >
                Send
              </button>
            </form>
            <p className="mt-2 text-center text-[10px] text-slate-500">
              Replay speaks the assistant&apos;s latest text reply.
            </p>
          </div>
        </section>
      )}

      <button
        onClick={() => setOpen((value) => !value)}
        aria-label="Ask Adnan AI"
        aria-expanded={open}
        className="vt-adnan-launcher ml-auto flex items-center gap-2 rounded-full border border-blue-400/60 bg-slate-950 p-2 pr-4 text-white shadow-xl hover:bg-blue-950"
      >
        <Image
          src="/assistant/adnan-sajjad-avatar.webp"
          alt=""
          width={48}
          height={48}
          className="h-12 w-12 rounded-full bg-slate-800 object-contain"
         unoptimized/>
        <span className="text-sm font-semibold">Ask Adnan AI</span>
      </button>
    </div>
  );
}
