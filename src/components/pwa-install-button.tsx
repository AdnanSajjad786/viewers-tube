"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type InstallOption =
  | "android-mobile"
  | "iphone"
  | "android-tablet"
  | "ipad"
  | "firefox"
  | "desktop"
  | "tv";

const STANDALONE_QUERY = "(display-mode: standalone)";
let installedByEvent = false;

function subscribeToInstallState(onChange: () => void) {
  const media = window.matchMedia(STANDALONE_QUERY);
  const onInstalled = () => {
    installedByEvent = true;
    onChange();
  };
  media.addEventListener("change", onChange);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

function getInstallSnapshot() {
  return installedByEvent ||
    window.matchMedia(STANDALONE_QUERY).matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function getServerInstallSnapshot() {
  return false;
}

function detectRecommendedOption(): InstallOption {
  const ua = navigator.userAgent.toLowerCase();
  const platform = navigator.platform || "";
  const isIPad = /ipad/.test(ua) ||
    (platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isIPhone = /iphone|ipod/.test(ua);
  const isAndroid = /android/.test(ua);
  const isTV = /smart-tv|smarttv|hbbtv|webos|tizen|googletv|appletv|aftb|aftt|netcast|viera|bravia/.test(ua);
  const isFirefox = /firefox|fxios/.test(ua);

  if (isTV) return "tv";
  if (isIPad) return "ipad";
  if (isIPhone) return "iphone";
  if (isAndroid) return /mobile/.test(ua) ? "android-mobile" : "android-tablet";
  if (isFirefox) return "firefox";
  return "desktop";
}

const OPTIONS: { id: InstallOption; label: string; instructions: string }[] = [
  {
    id: "android-mobile",
    label: "Android Mobile Installation",
    instructions:
      "For Android phones: in Chrome or another compatible browser, open the browser menu and look for Install app or Add to Home screen. If a native installation prompt appears, choose Install. Firefox and other browsers may offer a home-screen shortcut instead. The exact menu depends on your browser and version.",
  },
  {
    id: "iphone",
    label: "iPhone Installation",
    instructions:
      "For iPhone: open Viewers Tube in Safari, tap Share, choose Add to Home Screen, then tap Add. This creates a Home Screen icon. Other iPhone browsers may expose an Add to Home Screen route depending on the iOS version; Safari is the recommended method.",
  },
  {
    id: "android-tablet",
    label: "Android Tablet Installation",
    instructions:
      "For Android tablets: use a compatible browser's menu and choose Install app or Add to Home screen when offered. If no install option appears, bookmark Viewers Tube and continue using it in the browser. Availability depends on the browser and tablet software.",
  },
  {
    id: "ipad",
    label: "iPad Installation",
    instructions:
      "For iPad: open Viewers Tube in Safari, tap Share, choose Add to Home Screen, and confirm Add. This creates a Home Screen icon. Installation options can vary with iPadOS and the browser.",
  },
  {
    id: "firefox",
    label: "Firefox Installation & Shortcuts",
    instructions:
      "Firefox supports using Viewers Tube as a website, but Firefox desktop does not provide the standard Chromium-style PWA installation prompt. On Firefox Android, check the browser menu for Install or Add to Home screen. On desktop, use a Firefox-provided app or shortcut feature if your version and operating system offer one; otherwise bookmark the site or create a system shortcut. This does not install a native app.",
  },
  {
    id: "desktop",
    label: "Desktop Installation",
    instructions:
      "For Windows, Linux and macOS: Chrome and Edge may offer Install Viewers Tube in the address bar or browser menu when the site meets their installation requirements. Safari on macOS may offer File → Add to Dock. Firefox desktop does not offer the same standard PWA install prompt; use a supported shortcut or bookmark option instead.",
  },
  {
    id: "tv",
    label: "Smart TV Viewing & Setup",
    instructions:
      "For Samsung Tizen, LG webOS, Android TV, Google TV, Fire TV and other Smart TVs: open Viewers Tube in the TV's web browser if available. Use the TV remote to navigate; browser support and video playback vary by model. Check the TV app store for a native Viewers Tube app if one is published for your platform. This website cannot install a native TV app or guarantee compatibility with every TV model.",
  },
];

export function PwaInstallButton({ compact = false }: { compact?: boolean }) {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const router = useRouter();
  const [showHelp, setShowHelp] = useState(false);
  const [selectedOption, setSelectedOption] = useState<InstallOption>("desktop");
  const [copied, setCopied] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  const installed = useSyncExternalStore(
    subscribeToInstallState,
    getInstallSnapshot,
    getServerInstallSnapshot
  );

  const selected = OPTIONS.find((option) => option.id === selectedOption) ?? OPTIONS[5];

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setSelectedOption(detectRecommendedOption());
    });

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setPromptEvent(null);
      setShowHelp(false);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    let active = true;
    let hadController = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      if (hadController && active) setUpdateReady(true);
      hadController = true;
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    void navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    }).then(async (registration) => {
      if (!active) return;
      if (registration.waiting && navigator.serviceWorker.controller) {
        setUpdateReady(true);
      }
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (active && worker.state === "installed" && navigator.serviceWorker.controller) {
            setUpdateReady(true);
          }
        });
      });
      try {
        await registration.update();
      } catch {
        // The browser retries its normal service-worker update check.
      }
    }).catch(() => {
      // The website remains usable if service workers are unavailable.
    });

    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  async function install() {
    if (!promptEvent) {
      setShowHelp(true);
      return;
    }
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } finally {
      setPromptEvent(null);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setActionMessage("Viewers Tube link copied. Open it in your preferred browser.");
    } catch {
      setCopied(false);
      setActionMessage("Clipboard access is unavailable in this browser. Use the browser address bar to copy the website address.");
    }
  }

  async function runDeviceAction() {
    setActionMessage("");

    // Use the browser's real installation prompt when it is available.
    if (promptEvent && ["android-mobile", "android-tablet", "desktop"].includes(selectedOption)) {
      try {
        await promptEvent.prompt();
        const result = await promptEvent.userChoice;
        setActionMessage(
          result.outcome === "accepted"
            ? "The browser accepted the installation request."
            : "Installation was not accepted. You can use the browser menu instead."
        );
      } catch {
        setActionMessage("The browser could not open its installation prompt. Use its menu for installation options.");
      } finally {
        setPromptEvent(null);
      }
      return;
    }

    // On Apple devices, open the native share sheet where supported.
    if (["iphone", "ipad"].includes(selectedOption)) {
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title: "Viewers Tube", url: window.location.href });
          setActionMessage("In the sharing options, choose Add to Home Screen if it is available.");
          return;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") return;
        }
      }
      await copyLink();
      setActionMessage("Open Viewers Tube in Safari, then use Share and choose Add to Home Screen.");
      return;
    }

    // Other platforms: open native sharing where supported, otherwise copy the link.
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Viewers Tube", url: window.location.href });
        setActionMessage("Sharing opened. Choose an available device or browser action.");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }

    await copyLink();
  }

  async function checkForUpdates() {
    if (!("serviceWorker" in navigator)) return;
    setChecking(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      await registration?.update();
      if (registration?.waiting && navigator.serviceWorker.controller) {
        setUpdateReady(true);
      }
    } catch {
      // Network or browser restrictions may delay the next update check.
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="w-full space-y-2">
      {!installed && (
        <button
          type="button"
          onClick={() => void install()}
          aria-label="Install Viewers Tube App"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-slate-950 px-3 py-2 text-center text-xs font-semibold text-white shadow-lg hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          <span aria-hidden="true">↓</span>
          {compact ? <span className="sr-only">Install Viewers Tube App</span> : <span>Install Viewers Tube App</span>}
        </button>
      )}

      {installed && !updateReady && (
        <button
          type="button"
          onClick={() => void checkForUpdates()}
          disabled={checking}
          className="min-h-10 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-60"
        >
          {checking ? "Checking for updates…" : compact ? "↻" : "Check Viewers Tube updates"}
        </button>
      )}

      {updateReady && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/50 p-3 text-white">
          <p className="text-xs font-bold">Viewers Tube update available</p>
          <p className="mt-1 text-[11px] leading-5 text-slate-300">
            A newer version is ready. Refresh to load it. Save any unfinished work first.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 min-h-9 w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold hover:bg-emerald-600"
          >
            Refresh to update
          </button>
        </div>
      )}

      {showHelp && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="vt-install-title"
            className="my-auto max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-slate-950 p-5 text-white shadow-2xl sm:p-6"
          >
            <h2 id="vt-install-title" className="text-xl font-bold">Install or access Viewers Tube</h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Choose your device. The highlighted option is based on the browser and device detected.
              Installation availability depends on your browser and operating system.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selectedOption === option.id}
                  onClick={() => {
                    setSelectedOption(option.id);
                    setCopied(false);
                  }}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-left text-xs font-semibold ${
                    selectedOption === option.id
                      ? "border-cyan-300 bg-cyan-950 text-cyan-100"
                      : "border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  }`}
                >
                  {option.label}
                  {selectedOption === option.id && <span className="ml-2 text-cyan-300">✓ Selected</span>}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-cyan-300/20 bg-slate-900 p-4">
              <h3 className="text-sm font-bold text-cyan-200">{selected.label}</h3>
              <p className="mt-2 text-xs text-slate-400">
                Choose an action below. Your browser and device determine which installation options are available.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void runDeviceAction()}
                  className="min-h-11 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-bold text-white hover:bg-cyan-600"
                >
                  {promptEvent && ["android-mobile", "android-tablet", "desktop"].includes(selectedOption)
                    ? "Install Viewers Tube"
                    : ["iphone", "ipad"].includes(selectedOption)
                      ? "Open Share / Add to Home Screen"
                      : selectedOption === "tv"
                        ? "Share Viewers Tube Link"
                        : "Open Installation / Sharing Options"}
                </button>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="min-h-11 rounded-lg border border-cyan-300/30 bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700"
                >
                  {copied ? "Link Copied" : "Copy Website Link"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowHelp(false);
                    router.push("/");
                  }}
                  className="min-h-11 rounded-lg border border-white/15 bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700"
                >
                  Watch Viewers Tube
                </button>
              </div>
              {actionMessage && (
                <p role="status" aria-live="polite" className="mt-3 text-xs leading-5 text-cyan-200">
                  {actionMessage}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="min-h-10 rounded-lg border border-cyan-300/30 bg-slate-800 px-4 py-2 text-sm font-semibold hover:bg-slate-700"
              >
                {copied ? "Link copied" : "Copy Viewers Tube Link"}
              </button>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="min-h-10 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold hover:bg-cyan-600"
              >
                Close
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Some devices require you to confirm installation in their own browser or system menu. A copied or shared link is not a native app installation.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
