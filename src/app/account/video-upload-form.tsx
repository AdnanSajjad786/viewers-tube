"use client";

import { useState, useRef, useEffect } from "react";

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new Error("The server request timed out. Check your connection and try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

type SubtitleDraft = {
  id: string;
  languageCode: string;
  languageName: string;
  label: string;
  format: "SRT" | "VTT";
  content: string;
  isDefault: boolean;
};

type ChapterDraft = {
  id: string;
  title: string;
  timestamp: string;
};

function chapterTimestampMs(value: string): number | null {
  const match = value.trim().match(/^(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)(?:\.(\d{1,3}))?$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const milliseconds = Number((match[4] || "0").padEnd(3, "0"));
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + milliseconds;
}

const categories = ["Music","Education","Entertainment","Gaming","News","Sports","Technology","Science","Travel","Lifestyle","Comedy","Film & Animation","People & Blogs","How-to & Style","Autos & Vehicles","Nonprofits & Activism"];

export function VideoUploadForm() {
  const [uploadType, setUploadType] = useState<"VIDEO" | "SHORT">("VIDEO");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [category, setCategory] = useState("");
  const [language, setLanguage] = useState("");
  const [visibility, setVisibility] = useState("PUBLIC");
  const [remixAllowed, setRemixAllowed] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const uploadXhr = useRef<XMLHttpRequest | null>(null);
  const cancelRequested = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [subtitles, setSubtitles] = useState<SubtitleDraft[]>([]);
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [scheduleMin, setScheduleMin] = useState("");

  useEffect(() => {
    const minimum = new Date(Date.now() + 60000);
    minimum.setMinutes(minimum.getMinutes() - minimum.getTimezoneOffset());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Set browser-local scheduling minimum after hydration.
    setScheduleMin(minimum.toISOString().slice(0, 16));
  }, []);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return setMessage("Choose a video first.");
    if (!description.trim()) return setMessage("Please enter a video description.");

    if (subtitles.length > 10) {
      return setMessage("You can add up to 10 subtitle language tracks.");
    }
    if (subtitles.some(track =>
      !/^[a-zA-Z0-9-]{2,20}$/.test(track.languageCode.trim()) ||
      !track.languageName.trim() || !track.label.trim() ||
      !track.content.trim() || !/(-->|WEBVTT)/i.test(track.content)
    )) {
      return setMessage("Please check the language details and content of each subtitle track.");
    }
    if (subtitles.filter(track => track.isDefault).length > 1) {
      return setMessage("Choose no more than one default subtitle language.");
    }
    if (chapters.length > 100) {
      return setMessage("You can add up to 100 chapters.");
    }

    const normalizedChapters = chapters.map(chapter => ({
      title: chapter.title.trim(),
      startMs: chapterTimestampMs(chapter.timestamp),
    }));
    if (normalizedChapters.some(chapter =>
      !chapter.title || chapter.title.length > 120 || chapter.startMs === null
    )) {
      return setMessage("Check every chapter title and timestamp. Use MM:SS or HH:MM:SS.");
    }
    for (let i = 1; i < normalizedChapters.length; i++) {
      if (normalizedChapters[i].startMs! <= normalizedChapters[i - 1].startMs!) {
        return setMessage("Chapter timestamps must be in strictly increasing order.");
      }
    }
    setBusy(true);
    setProgress(0);
    setUploading(false);
    cancelRequested.current = false;
    let initializedVideoId: string | null = null;
    setMessage("Preparing secure upload...");

    try {
      const initResponse = await fetchWithTimeout("/api/videos/upload/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title, description, hashtags: hashtags.split(/[\s,]+/).map(tag => tag.replace(/^#+/, "").trim().toLowerCase()).filter(Boolean), category, language, visibility,
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          remixAllowed,
          isShort: uploadType === "SHORT",
          contentType: file.type, size: file.size,
        }),
      }, 90000);
      const init = await initResponse.json();
      if (!initResponse.ok) throw new Error(init.error || "Could not start upload.");
      initializedVideoId = init.videoId;

      setMessage("Uploading directly to your Backblaze bucket...");
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        uploadXhr.current = xhr;
        setUploading(true);
        let inactivityTimer: number | undefined;
        let inactivityTimedOut = false;

        const clearInactivityTimer = () => {
          if (inactivityTimer !== undefined) {
            window.clearTimeout(inactivityTimer);
            inactivityTimer = undefined;
          }
        };

        const resetInactivityTimer = () => {
          clearInactivityTimer();
          inactivityTimer = window.setTimeout(() => {
            inactivityTimedOut = true;
            xhr.abort();
          }, 180000);
        };

        xhr.open("PUT", init.uploadUrl);
        Object.entries(init.requiredHeaders || {}).forEach(([key, value]) => {
          xhr.setRequestHeader(key, String(value));
        });
        // Use a progress-resetting inactivity timeout, not a total upload limit.
        xhr.timeout = 0;

        xhr.upload.onprogress = (event) => {
          resetInactivityTimer();
          if (event.lengthComputable && event.total > 0) {
            const percent = Math.round((event.loaded / event.total) * 100);
            setProgress(percent);
            setMessage(`Uploading to storage... ${percent}%`);
          }
        };
        xhr.onload = () => {
          clearInactivityTimer();
          uploadXhr.current = null;
          setUploading(false);
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Storage upload failed (HTTP ${xhr.status}). Check storage CORS settings or retry.`));
        };
        xhr.onerror = () => {
          clearInactivityTimer();
          uploadXhr.current = null;
          setUploading(false);
          reject(new Error("Network error during upload. Check your connection and retry."));
        };
        xhr.onabort = () => {
          clearInactivityTimer();
          uploadXhr.current = null;
          setUploading(false);
          reject(new Error(
            inactivityTimedOut
              ? "Upload paused for too long without progress and was stopped. Check your connection and retry."
              : "Upload cancelled. The incomplete upload was not verified."
          ));
        };
        xhr.ontimeout = () => {
          clearInactivityTimer();
          uploadXhr.current = null;
          setUploading(false);
          reject(new Error("Upload timed out. Check your connection and retry."));
        };
        resetInactivityTimer();
        xhr.send(file);
      });

      setMessage("Verifying video and queueing processing...");
      const completeResponse = await fetchWithTimeout("/api/videos/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: init.videoId,
          subtitles,
          chapters: normalizedChapters.map((chapter, position) => ({
            title: chapter.title,
            startMs: chapter.startMs,
            position,
          })),
        }),
      }, 120000);
      const complete = await completeResponse.json();
      if (!completeResponse.ok) throw new Error(complete.error || "Video verification failed.");

      setProgress(100);
      setMessage("Upload verified. Your video is processing; it will appear in Studio when ready. ID: " + complete.videoId);
      setTitle(""); setDescription(""); setHashtags(""); setCategory(""); setLanguage(""); setVisibility("PUBLIC"); setRemixAllowed(false); setScheduledAt(""); setFile(null); setUploadType("VIDEO");
      setSubtitles([]);
      setChapters([]);
      const input = document.getElementById("vt-video-file") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Upload failed.";

      if (initializedVideoId) {
        try {
          const cleanupResponse = await fetchWithTimeout("/api/videos/upload/cancel", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId: initializedVideoId }),
          }, 30000);

          const cleanup = await cleanupResponse.json();

          if (!cleanupResponse.ok) {
            setMessage(`${errorMessage} Server cleanup failed; please check Studio.`);
          } else if (cleanup.updated > 0) {
            setMessage(
              cancelRequested.current
                ? "Upload cancelled and unfinished video marked as failed."
                : `${errorMessage} The unfinished upload was safely marked as failed.`
            );
          } else {
            setMessage(
              `${errorMessage} The upload may already be queued for processing; check Studio before retrying.`
            );
          }
        } catch {
          setMessage(
            `${errorMessage} Cleanup could not reach the server. Check Studio before retrying.`
          );
        }
      } else {
        setMessage(errorMessage);
      }
    } finally {
      uploadXhr.current = null;
      setUploading(false);
      cancelRequested.current = false;
      setBusy(false);
    }
  }

  function cancelUpload() {
    if (!uploadXhr.current) return;
    cancelRequested.current = true;
    uploadXhr.current.abort();
  }

  return (
    <form onSubmit={upload} className="grid gap-4 md:grid-cols-2">
      <label className="text-sm text-slate-300 md:col-span-2">Content type
        <select value={uploadType} onChange={e => setUploadType(e.target.value as "VIDEO" | "SHORT")} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="VIDEO">Long-form video</option>
          <option value="SHORT">Short</option>
        </select>
        <span className="text-[11px] text-slate-500">Choose where this upload will appear in Studio.</span>
      </label>

      <label className="text-sm text-slate-300 md:col-span-2">{uploadType === "SHORT" ? "Short title" : "Video title"} <span className="text-red-300">*</span>
        <input required maxLength={180} value={title} onChange={e => setTitle(e.target.value)} placeholder="Add a clear, descriptive title" className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white outline-none focus:border-cyan-300/60" />
      </label>

      <label className="text-sm text-slate-300 md:col-span-2">Description <span className="text-red-300">*</span>
        <textarea required maxLength={5000} rows={4} value={description} onChange={e => setDescription(e.target.value)} placeholder="Tell viewers what your video is about. Avoid sharing private personal information." className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white outline-none focus:border-cyan-300/60" />
        <span className="text-[11px] text-slate-500">{description.length}/5,000 characters</span>
      </label>


      <div className="md:col-span-2">
        <label className="text-sm text-slate-300" htmlFor="vt-video-hashtags">
          Hashtags
        </label>
        <textarea
          id="vt-video-hashtags"
          rows={3}
          maxLength={20000}
          value={hashtags}
          onChange={e => setHashtags(e.target.value)}
          placeholder="#technology #education #creativity"
          className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white outline-none focus:border-cyan-300/60"
        />
        <div className="mt-1 flex justify-between gap-3 text-[11px] text-slate-500">
          <span>Separate hashtags with spaces, commas or new lines. Maximum 20,000 characters.</span>
          <span className="shrink-0">{hashtags.length.toLocaleString()}/20,000</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {[...new Set([
            ...title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [],
            ...description.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [],
            ...category.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [],
            "shorts", "video", "creator", "community", "learning",
            "technology", "entertainment", "creative", "worldwide"
          ])]
            .filter(word => !hashtags.toLowerCase().split(/[\s,]+/).some(tag => tag.replace(/^#+/, "") === word))
            .slice(0, 12)
            .map(word => (
              <button
                key={word}
                type="button"
                onClick={() => setHashtags(current => (current.trim() ? current.trim() + " " : "") + "#" + word)}
                className="rounded-full border border-cyan-300/20 bg-cyan-300/5 px-3 py-1 text-xs text-cyan-200 hover:bg-cyan-300/15"
              >
                + #{word}
              </button>
            ))}
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Suggestions are based on your video content and general topic ideas; they are not live trend or reach guarantees.
        </p>
      </div>

      <label className="text-sm text-slate-300">Category
        <select value={category} onChange={e => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="">Choose category</option>{categories.map(x => <option key={x}>{x}</option>)}
        </select>
      </label>

      <label className="text-sm text-slate-300">Video language
        <select value={language} onChange={e => setLanguage(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="">Auto / not specified</option>
          <option value="en">English</option><option value="ur">Urdu</option><option value="ar">Arabic</option><option value="hi">Hindi</option><option value="pa">Punjabi</option><option value="ps">Pashto</option><option value="sd">Sindhi</option><option value="bn">Bengali</option>
        </select>
      </label>

      <label className="text-sm text-slate-300">Visibility
        <select value={visibility} onChange={e => setVisibility(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="PUBLIC">Public</option><option value="UNLISTED">Unlisted</option><option value="PRIVATE">Private</option>
        </select>
      </label>

      <section className="md:col-span-2 rounded-xl border border-white/10 bg-[#090f1d] p-4">
        <label className="flex items-start gap-3 text-sm text-slate-200">
          <input
            type="checkbox"
            checked={remixAllowed}
            onChange={event => setRemixAllowed(event.target.checked)}
            disabled={busy}
            className="mt-1 accent-cyan-300"
          />
          <span>
            <span className="font-semibold">Allow others to create edited versions of this video</span>
            <span className="mt-1 block text-xs text-slate-400">
              Off by default. If enabled, other creators may be allowed to make separate versions; your original video remains unchanged.
            </span>
          </span>
        </label>
      </section>

      <label className="text-sm text-slate-300">Schedule publishing (optional)
        <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} min={scheduleMin || undefined} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white" />
        <span className="text-[11px] text-slate-500">Leave blank to publish as soon as processing is complete. Scheduled videos stay private until release.</span>
      </label>

      <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-[#090f1d] p-4">
        <h3 className="font-semibold text-cyan-200">Subtitles and captions (optional)</h3>
        <p className="mt-1 text-xs text-slate-400">
          Upload your own SRT or VTT files. Multiple languages are supported.
        </p>
        <input
          type="file"
          accept=".srt,.vtt"
          disabled={busy || subtitles.length >= 10}
          className="mt-3 block w-full text-sm text-slate-300"
          onChange={async event => {
            const input = event.currentTarget;
            const selected = input.files?.[0];
            if (!selected) return;
            const extension = selected.name.toLowerCase().split(".").pop();
            if (extension !== "srt" && extension !== "vtt") {
              setMessage("Choose an SRT or VTT subtitle file.");
              input.value = "";
              return;
            }
            if (selected.size > 1024 * 1024) {
              setMessage("Each subtitle file must be no larger than 1 MB.");
              input.value = "";
              return;
            }
            if (subtitles.length >= 10) {
              setMessage("You can add up to 10 subtitle tracks.");
              input.value = "";
              return;
            }
            try {
              const content = await selected.text();
              if (!content.trim() || !/(-->|WEBVTT)/i.test(content)) {
                throw new Error("The selected file does not look like an SRT/VTT subtitle file.");
              }
              const code = language || "en";
              const format = extension.toUpperCase() as "SRT" | "VTT";
              setSubtitles(current => [...current, {
                id: crypto.randomUUID(),
                languageCode: code,
                languageName: code.toUpperCase(),
                label: selected.name.replace(/\.(srt|vtt)$/i, ""),
                format,
                content,
                isDefault: current.length === 0,
              }]);
              setMessage("");
            } catch (error) {
              setMessage(error instanceof Error ? error.message : "Could not read subtitle file.");
            }
            input.value = "";
          }}
        />

        <div className="mt-3 grid gap-3">
          {subtitles.map((track, index) => (
            <div key={track.id} className="rounded-lg border border-white/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-white">{track.label} ({track.format})</strong>
                <button type="button" disabled={busy}
                  onClick={() => setSubtitles(current => current.filter(item => item.id !== track.id))}
                  className="text-xs text-red-300">Remove</button>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <input aria-label="Subtitle language code" value={track.languageCode}
                  maxLength={20} placeholder="Language code"
                  onChange={e => setSubtitles(current => current.map((item, i) =>
                    i === index ? {...item, languageCode: e.target.value} : item
                  ))}
                  className="min-w-0 rounded border border-white/10 bg-slate-900 p-2 text-sm text-white" />
                <input aria-label="Subtitle language name" value={track.languageName}
                  maxLength={60} placeholder="Language name"
                  onChange={e => setSubtitles(current => current.map((item, i) =>
                    i === index ? {...item, languageName: e.target.value} : item
                  ))}
                  className="min-w-0 rounded border border-white/10 bg-slate-900 p-2 text-sm text-white" />
                <input aria-label="Subtitle track label" value={track.label}
                  maxLength={80} placeholder="Track label"
                  onChange={e => setSubtitles(current => current.map((item, i) =>
                    i === index ? {...item, label: e.target.value} : item
                  ))}
                  className="min-w-0 rounded border border-white/10 bg-slate-900 p-2 text-sm text-white" />
              </div>
              <label className="mt-2 flex items-center gap-2 text-xs text-slate-300">
                <input type="radio" name="default-subtitle" checked={track.isDefault}
                  onChange={() => setSubtitles(current => current.map(item => ({
                    ...item, isDefault: item.id === track.id
                  })))} />
                Default subtitle language
              </label>
              <details className="mt-2 text-xs text-slate-400">
                <summary className="cursor-pointer">Preview subtitle file</summary>
                <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2">{track.content.slice(0, 1200)}</pre>
              </details>
            </div>
          ))}
        </div>
      </section>

      <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-[#090f1d] p-4">
        <h3 className="font-semibold text-cyan-200">Video chapters (optional)</h3>
        <p className="mt-1 text-xs text-slate-400">
          Use MM:SS or HH:MM:SS. Chapters must be in chronological order.
        </p>
        <div className="mt-3 grid gap-2">
          {chapters.map((chapter, index) => (
            <div key={chapter.id} className="grid grid-cols-[minmax(0,1fr)_105px_auto_auto] gap-2">
              <input aria-label="Chapter title" value={chapter.title} maxLength={120}
                placeholder="Chapter title"
                onChange={e => setChapters(current => current.map((item, i) =>
                  i === index ? {...item, title: e.target.value} : item
                ))}
                className="min-w-0 rounded border border-white/10 bg-slate-900 p-2 text-sm text-white" />
              <input aria-label="Chapter timestamp" value={chapter.timestamp}
                placeholder="00:00"
                onChange={e => setChapters(current => current.map((item, i) =>
                  i === index ? {...item, timestamp: e.target.value} : item
                ))}
                className="w-full rounded border border-white/10 bg-slate-900 p-2 text-sm text-white" />
              <button type="button" disabled={busy || index === 0}
                onClick={() => setChapters(current => {
                  const next = [...current];
                  [next[index - 1], next[index]] = [next[index], next[index - 1]];
                  return next;
                })}
                className="rounded border border-white/10 px-2 text-xs text-white">↑</button>
              <button type="button" disabled={busy}
                onClick={() => setChapters(current => current.filter(item => item.id !== chapter.id))}
                className="rounded border border-red-400/30 px-2 text-xs text-red-300">×</button>
            </div>
          ))}
        </div>
        <button type="button" disabled={busy || chapters.length >= 100}
          onClick={() => setChapters(current => [...current, {
            id: crypto.randomUUID(), title: "", timestamp: ""
          }])}
          className="mt-3 rounded-lg border border-cyan-300/30 px-3 py-2 text-sm text-cyan-200">
          + Add chapter
        </button>
        {chapters.length > 0 && (
          <div className="mt-3 rounded-lg bg-black/20 p-3 text-xs text-slate-300">
            <strong>Chapter preview</strong>
            {chapters.map((chapter, index) => (
              <div key={chapter.id} className="mt-1">{index + 1}. {chapter.timestamp || "--:--"} — {chapter.title || "Untitled chapter"}</div>
            ))}
          </div>
        )}
      </section>

      <label className="text-sm text-slate-300 md:col-span-2">Video file <span className="text-red-300">*</span>
        <input id="vt-video-file" required type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e => setFile(e.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-lg border border-dashed border-white/20 bg-[#090f1d] p-4 text-sm text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-cyan-300 file:px-3 file:py-2 file:font-semibold file:text-slate-950" />
        <span className="text-[11px] text-slate-500">MP4, WebM or MOV · Maximum 5 GB. Uploads go directly to your verified storage bucket.</span>
      </label>

      <div className="md:col-span-2">
        <button type="submit" disabled={busy || !file} className="rounded-lg bg-cyan-300 px-6 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? "Uploading…" : uploadType === "SHORT" ? "Upload and process Short" : "Upload and process video"}
        </button>
        {busy && progress > 0 && (
          <div className="mt-3 w-full" aria-live="polite">
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full rounded-full bg-cyan-300 transition-[width] duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-300">{progress}% uploaded</p>
          </div>
        )}
        {busy && uploading && (
          <button type="button" onClick={cancelUpload}
            className="mt-3 rounded-lg border border-red-400/50 px-4 py-2 text-sm text-red-300 hover:bg-red-400/10">
            Cancel upload
          </button>
        )}
        {message && <p role="status" className="mt-3 break-words text-sm text-cyan-200">{message}</p>}
      </div>
    </form>
  );
}
