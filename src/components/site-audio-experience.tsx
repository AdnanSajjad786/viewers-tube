"use client";

import { useEffect, useRef, useState } from "react";

type AudioSettings = {
  sound: boolean;
  voice: boolean;
  volume: number;
};

const defaults: AudioSettings = {
  sound: true,
  voice: true,
  volume: 35,
};

export function SiteAudioExperience({ compact = false }: { compact?: boolean }) {
  const [settings, setSettings] = useState(defaults);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const lastSoundRef = useRef(0);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem("vt-global-audio-v1");
        if (saved) {
          const parsed = JSON.parse(saved);
          setSettings({
            sound: parsed.sound !== false,
            voice: parsed.voice !== false,
            volume: Math.max(0, Math.min(100, Number(parsed.volume ?? 35))),
          });
        }
      } catch {
        // Keep default audio settings.
      }
      setReady(true);
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (ready) {
      try {
        localStorage.setItem("vt-global-audio-v1", JSON.stringify(settings));
      } catch {
        // Audio still works for this session if storage is unavailable.
      }
    }
  }, [settings, ready]);

  useEffect(() => {
    function playTone(kind: "hover" | "click" | "expand" | "collapse") {
      if (!settings.sound || settings.volume === 0) return;

      const now = performance.now();
      if (kind === "hover" && now - lastSoundRef.current < 90) return;
      lastSoundRef.current = now;

      try {
        const AudioClass = window.AudioContext;
        if (!AudioClass) return;

        const context = audioRef.current ?? new AudioClass();
        audioRef.current = context;

        if (context.state === "suspended") void context.resume();

        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime;
        const volume = (settings.volume / 100) * 0.055;

        const patterns = {
          hover: { from: 1050, to: 820, duration: 0.055, wave: "sine" as OscillatorType },
          click: { from: 680, to: 510, duration: 0.085, wave: "sine" as OscillatorType },
          expand: { from: 240, to: 1050, duration: 0.42, wave: "triangle" as OscillatorType },
          collapse: { from: 950, to: 150, duration: 0.32, wave: "triangle" as OscillatorType },
        };

        const pattern = patterns[kind];
        oscillator.type = pattern.wave;
        oscillator.frequency.setValueAtTime(pattern.from, start);
        oscillator.frequency.exponentialRampToValueAtTime(pattern.to, start + pattern.duration);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(volume, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + pattern.duration);

        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + pattern.duration + 0.02);
      } catch {
        // Browser audio may be unavailable or blocked.
      }
    }

    function speak(label: string) {
      if (!settings.voice || !("speechSynthesis" in window)) return;
      const text = label.replace(/\s+/g, " ").trim().slice(0, 90);
      if (!text) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = 1.04;
      utterance.pitch = 1;
      utterance.volume = settings.volume / 100;
      window.speechSynthesis.speak(utterance);
    }

    function onPointerOver(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-audio-ignore], video, audio, input, textarea, select")) return;

      const interactive = target.closest(
        'a, button, [role="button"], [data-audio-label], section'
      );
      if (!interactive) return;

      const related = event.relatedTarget;
      if (related instanceof Node && interactive.contains(related)) return;

      playTone("hover");
    }

    function onClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-audio-ignore], video, audio, input, textarea, select")) return;

      const control = target.closest(
        'a, button, [role="button"], [data-audio-label]'
      );
      if (!control) return;

      const explicit = control.getAttribute("data-audio-label");
      const aria = control.getAttribute("aria-label");
      const title = control.getAttribute("title");
      const label = (explicit || aria || title || control.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 90);

      if (/^expand sidebar$/i.test(label)) {
        playTone("expand");
        speak("Sidebar expanded");
        return;
      }

      if (/^collapse sidebar$/i.test(label)) {
        playTone("collapse");
        speak("Sidebar minimized");
        return;
      }

      playTone("click");
      if (label) speak(label);
    }

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("click", onClick, true);

    return () => {
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [settings]);

  return (
    <div
      data-audio-ignore
      className="relative w-full font-sans"
    >
      {open && (
        <div className={`${compact ? "fixed left-[84px] bottom-4 z-[130] w-[min(310px,calc(100vw-6rem))]" : "mb-3 w-full max-w-full"} rounded-2xl border border-cyan-200/20 bg-[#091326]/95 p-4 text-white shadow-2xl backdrop-blur-xl`}>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold tracking-wide">VIEWERS TUBE AUDIO</p>
              <p className="text-[10px] text-slate-400">Global sound & voice controls</p>
            </div>
            <button
              type="button"
              aria-label="Close audio settings"
              onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-1 text-slate-300 hover:bg-white/10"
            >
              ✕
            </button>
          </div>

          <label className="mb-3 flex items-center justify-between text-sm">
            Sound effects
            <input
              type="checkbox"
              checked={settings.sound}
              onChange={(e) => setSettings((s) => ({ ...s, sound: e.target.checked }))}
            />
          </label>

          <label className="mb-3 flex items-center justify-between text-sm">
            Voice announcements
            <input
              type="checkbox"
              checked={settings.voice}
              onChange={(e) => setSettings((s) => ({ ...s, voice: e.target.checked }))}
            />
          </label>

          <label className="mb-3 block text-sm">
            <span className="mb-2 flex justify-between">
              <span>Volume</span>
              <span>{settings.volume}%</span>
            </span>
            <input
              className="w-full accent-cyan-300"
              type="range"
              min="0"
              max="100"
              value={settings.volume}
              onChange={(e) => setSettings((s) => ({ ...s, volume: Number(e.target.value) }))}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              if (settings.sound) {
                const context = audioRef.current ?? new AudioContext();
                audioRef.current = context;
                if (context.state === "suspended") void context.resume();
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.frequency.setValueAtTime(440, context.currentTime);
                oscillator.frequency.exponentialRampToValueAtTime(880, context.currentTime + 0.18);
                gain.gain.setValueAtTime(0.001, context.currentTime);
                gain.gain.linearRampToValueAtTime((settings.volume / 100) * 0.055, context.currentTime + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.25);
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.start();
                oscillator.stop(context.currentTime + 0.27);
              }
              if (settings.voice && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
                const message = new SpeechSynthesisUtterance("Viewers Tube audio is ready");
                message.lang = "en-US";
                message.volume = settings.volume / 100;
                window.speechSynthesis.speak(message);
              }
            }}
            className="w-full rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-300/20"
          >
            Test audio
          </button>
        </div>
      )}

      <button
        type="button"
        aria-label="Open global audio settings"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-200/25 bg-[#091326]/95 px-3 py-2 text-xs font-bold text-cyan-100 shadow-lg hover:border-cyan-200/50"
      >
        <span aria-hidden="true">♫</span>
        {compact ? <span className="sr-only">AUDIO</span> : "AUDIO"}
      </button>
    </div>
  );
}
