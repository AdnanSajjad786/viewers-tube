"use client";


import { VIDEO_CATEGORIES } from "@/lib/video-categories";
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

type UploadFingerprint = {
  name: string;
  size: number;
  lastModified: number;
  type: string;
};

type SavedUploadSession = {
  videoId: string;
  uploadId: string;
  fingerprint: UploadFingerprint;
  savedAt: number;
};

type UploadPart = {
  partNumber: number;
  url: string;
};

type CompletedUploadPart = {
  partNumber: number;
  etag: string;
};

type UploadSessionInfo = {
  partSize: number;
  totalParts?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUploadPart(value: unknown): value is UploadPart {
  return (
    isRecord(value) &&
    typeof value.partNumber === "number" &&
    Number.isSafeInteger(value.partNumber) &&
    typeof value.url === "string"
  );
}

function isCompletedUploadPart(value: unknown): value is CompletedUploadPart {
  return (
    isRecord(value) &&
    typeof value.partNumber === "number" &&
    Number.isSafeInteger(value.partNumber) &&
    typeof value.etag === "string"
  );
}

function isSavedUploadSession(value: unknown): value is SavedUploadSession {
  if (!isRecord(value) || !isRecord(value.fingerprint)) return false;
  const fingerprint = value.fingerprint;

  return (
    typeof value.videoId === "string" &&
    value.videoId.length > 0 &&
    typeof value.uploadId === "string" &&
    value.uploadId.length > 0 &&
    typeof fingerprint.name === "string" &&
    typeof fingerprint.size === "number" &&
    Number.isFinite(fingerprint.size) &&
    typeof fingerprint.lastModified === "number" &&
    Number.isFinite(fingerprint.lastModified) &&
    typeof fingerprint.type === "string" &&
    typeof value.savedAt === "number"
  );
}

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

const MAX_VIDEO_SIZE = 7 * 1024 * 1024 * 1024;

export function VideoUploadForm() {
  const [uploadType, setUploadType] = useState<"VIDEO" | "SHORT">("VIDEO");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [category, setCategory] = useState("");
  const [language, setLanguage] = useState("");
  const [visibility, setVisibility] = useState("PUBLIC");
  const [remixAllowed, setRemixAllowed] = useState(false);
  const [videoTags, setVideoTags] = useState("");
  const [collaborators, setCollaborators] = useState("");
  const [audience, setAudience] = useState("NOT_MADE_FOR_CHILDREN");
  const [ageRestricted, setAgeRestricted] = useState(false);
  const [paidPromotion, setPaidPromotion] = useState(false);
  const [brandPartnership, setBrandPartnership] = useState(false);
  const [aiDisclosure, setAiDisclosure] = useState(false);
  const [license, setLicense] = useState("STANDARD");
  const [embeddingAllowed, setEmbeddingAllowed] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  const [recordingDate, setRecordingDate] = useState("");
  const [recordingLocation, setRecordingLocation] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const uploadXhr = useRef<XMLHttpRequest | null>(null);
  const uploadXhrs = useRef<XMLHttpRequest[]>([]);
  const cancelRequested = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [subtitles, setSubtitles] = useState<SubtitleDraft[]>([]);
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [scheduleMin, setScheduleMin] = useState("");
  const [wizardStep, setWizardStep] = useState(1);

  useEffect(() => {
    const minimum = new Date(Date.now() + 60000);
    minimum.setMinutes(minimum.getMinutes() - minimum.getTimezoneOffset());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Set browser-local scheduling minimum after hydration.
    setScheduleMin(minimum.toISOString().slice(0, 16));
  }, []);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return setMessage("Choose the original video file. To resume, reselect the same file.");
    if (file.size > MAX_VIDEO_SIZE) return setMessage("The maximum upload size is 7 GiB per video.");
    if (!title.trim()) return setMessage("Please enter a video title.");
    if (!description.trim()) return setMessage("Please enter a video description.");

    if (subtitles.length > 10) return setMessage("You can add up to 10 subtitle language tracks.");
    if (subtitles.some(track =>
      !/^[a-zA-Z0-9-]{2,20}$/.test(track.languageCode.trim()) ||
      !track.languageName.trim() || !track.label.trim() ||
      !track.content.trim() || !/(-->|WEBVTT)/i.test(track.content)
    )) return setMessage("Please check the language details and content of each subtitle track.");
    if (subtitles.filter(track => track.isDefault).length > 1) {
      return setMessage("Choose no more than one default subtitle language.");
    }
    if (chapters.length > 100) return setMessage("You can add up to 100 chapters.");

    const normalizedChapters = chapters.map(chapter => ({
      title: chapter.title.trim(),
      startMs: chapterTimestampMs(chapter.timestamp),
    }));
    if (normalizedChapters.some(chapter =>
      !chapter.title || chapter.title.length > 120 || chapter.startMs === null
    )) return setMessage("Check every chapter title and timestamp. Use MM:SS or HH:MM:SS.");

    for (let i = 1; i < normalizedChapters.length; i++) {
      if (normalizedChapters[i].startMs! <= normalizedChapters[i - 1].startMs!) {
        return setMessage("Chapter timestamps must be in strictly increasing order.");
      }
    }

    const RESUME_KEY = "viewers-tube-video-upload-resume-v1";
    const fingerprint = {
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
      type: file.type,
    };

    setBusy(true);
    setProgress(0);
    setUploading(false);
    cancelRequested.current = false;
    uploadXhrs.current = [];
    uploadXhr.current = null;

    let initializedVideoId: string | null = null;
    let multipartUploadId: string | null = null;
    let keepSession = false;

    setMessage("Preparing secure upload...");

    try {
      let saved: SavedUploadSession | null = null;
      try {
        const raw = window.localStorage.getItem(RESUME_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (isSavedUploadSession(parsed)) {
            saved = parsed;
          } else {
            window.localStorage.removeItem(RESUME_KEY);
          }
        }
      } catch {
        window.localStorage.removeItem(RESUME_KEY);
      }

      // Reconcile browser recovery data with the authenticated server record.
      // A completed, failed, missing, or expired session must not block new uploads.
      if (saved !== null) {
        const statusResponse = await fetchWithTimeout(
          "/api/videos/upload/session-status",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId: saved.videoId }),
          },
          30000
        );

        const statusData: unknown = await statusResponse.json();
        if (
          !statusResponse.ok ||
          !isRecord(statusData) ||
          typeof statusData.resumable !== "boolean"
        ) {
          throw new Error(
            isRecord(statusData) && typeof statusData.error === "string"
              ? statusData.error
              : "Could not verify the previous upload session. Please retry."
          );
        }

        if (!statusData.resumable) {
          window.localStorage.removeItem(RESUME_KEY);
          saved = null;
        }
      }

      const canResume = saved !== null &&
        saved.fingerprint.name === fingerprint.name &&
        saved.fingerprint.size === fingerprint.size &&
        saved.fingerprint.lastModified === fingerprint.lastModified &&
        saved.fingerprint.type === fingerprint.type;

      let uploadInfo: UploadSessionInfo;
      let partsToUpload: UploadPart[] = [];
      let uploadedParts: CompletedUploadPart[] = [];

      if (canResume && saved !== null) {
        initializedVideoId = saved.videoId;
        multipartUploadId = saved.uploadId;
        keepSession = true;
        setMessage("Checking previously uploaded parts with Backblaze...");

        const resumeResponse = await fetchWithTimeout("/api/videos/upload/resume", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoId: saved.videoId }),
        }, 90000);

        const resumedData: unknown = await resumeResponse.json();
        if (!resumeResponse.ok) {
          const errorMessage =
            isRecord(resumedData) && typeof resumedData.error === "string"
              ? resumedData.error
              : "Could not resume the previous upload.";
          throw new Error(errorMessage);
        }

        if (
          !isRecord(resumedData) ||
          typeof resumedData.partSize !== "number" ||
          !Number.isSafeInteger(resumedData.partSize) ||
          resumedData.partSize <= 0 ||
          typeof resumedData.totalParts !== "number" ||
          !Number.isSafeInteger(resumedData.totalParts) ||
          resumedData.totalParts <= 0 ||
          !Array.isArray(resumedData.missingParts) ||
          !resumedData.missingParts.every(isUploadPart) ||
          !Array.isArray(resumedData.completedParts) ||
          !resumedData.completedParts.every(isCompletedUploadPart)
        ) {
          throw new Error("The storage server returned invalid resume details.");
        }

        uploadInfo = {
          partSize: resumedData.partSize,
          totalParts: resumedData.totalParts,
        };
        partsToUpload = resumedData.missingParts;
        uploadedParts = resumedData.completedParts;
        setMessage(`Resuming upload: ${uploadedParts.length} parts already stored; ${partsToUpload.length} remaining.`);
      } else {
        if (saved) {
          throw new Error("Another upload is still active. Reselect its original file to resume it before starting a different upload.");
        }

        const initResponse = await fetchWithTimeout("/api/videos/upload/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title, description,
            hashtags: hashtags.split(/[\s,]+/).map(tag => tag.replace(/^#+/, "").trim().toLowerCase()).filter(Boolean),
            category, language, visibility,
            scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
            remixAllowed,
            videoTags: videoTags.split(/[\n,]+/).map(tag => tag.trim()).filter(Boolean),
            collaborators: collaborators.split(/[\n,]+/).map(name => name.trim()).filter(Boolean),
            audience, ageRestricted, paidPromotion, brandPartnership, aiDisclosure,
            license, embeddingAllowed, notificationsEnabled, commentsEnabled,
            recordingDate: recordingDate ? new Date(recordingDate).toISOString() : null,
            recordingLocation,
            isShort: uploadType === "SHORT",
            contentType: file.type,
            size: file.size,
          }),
        }, 90000);

        const initData: unknown = await initResponse.json();
        if (!initResponse.ok) {
          const errorMessage =
            isRecord(initData) && typeof initData.error === "string"
              ? initData.error
              : "Could not start upload.";
          throw new Error(errorMessage);
        }

        if (
          !isRecord(initData) ||
          typeof initData.videoId !== "string" ||
          typeof initData.uploadId !== "string" ||
          typeof initData.partSize !== "number" ||
          !Number.isSafeInteger(initData.partSize) ||
          initData.partSize <= 0 ||
          !Array.isArray(initData.parts) ||
          initData.parts.length === 0 ||
          !initData.parts.every(isUploadPart)
        ) {
          throw new Error("The storage server returned invalid multipart upload details.");
        }

        const init = initData as {
          videoId: string;
          uploadId: string;
          partSize: number;
          parts: UploadPart[];
        };

        initializedVideoId = init.videoId;
        multipartUploadId = init.uploadId;
        uploadInfo = { partSize: init.partSize };
        partsToUpload = init.parts;

        saved = {
          videoId: init.videoId,
          uploadId: init.uploadId,
          fingerprint,
          savedAt: Date.now(),
        };
        window.localStorage.setItem(RESUME_KEY, JSON.stringify(saved));
      }

      const partSize = uploadInfo.partSize;
      if (!Number.isSafeInteger(partSize) || partSize <= 0) {
        throw new Error("The server returned an invalid part size.");
      }

      const totalParts = uploadInfo.totalParts ?? Math.ceil(file.size / partSize);
      if (!Number.isSafeInteger(totalParts) || totalParts <= 0) {
        throw new Error("The server returned an invalid total part count.");
      }
      const knownParts = new Set(uploadedParts.map(part => part.partNumber));
      const completedBytes = { value: uploadedParts.reduce((sum, part) => {
        const start = (part.partNumber - 1) * partSize;
        return sum + Math.min(partSize, file.size - start);
      }, 0) };
      const activeProgress = new Map<number, number>();

      setUploading(true);
      const updateProgress = () => {
        const activeBytes = Array.from(activeProgress.values()).reduce((a, b) => a + b, 0);
        setProgress(Math.min(99, Math.round(((completedBytes.value + activeBytes) / file.size) * 100)));
      };

      const uploadOnePart = async (part: { partNumber: number; url: string }) => {
        const start = (part.partNumber - 1) * partSize;
        const chunk = file.slice(start, Math.min(start + partSize, file.size));
        if (!chunk.size || typeof part.url !== "string") {
          throw new Error(`Invalid upload details for part ${part.partNumber}.`);
        }

        let lastError: Error | null = null;

        for (let attempt = 0; attempt < 4; attempt++) {
          if (cancelRequested.current) throw new Error("Upload cancelled.");

          try {
            const etag = await new Promise<string>((resolve, reject) => {
              const xhr = new XMLHttpRequest();
              uploadXhrs.current.push(xhr);
              uploadXhr.current = xhr;
              let inactivityTimer: number | undefined;
              let inactivityTimedOut = false;
              let settled = false;

              const cleanup = () => {
                if (inactivityTimer !== undefined) window.clearTimeout(inactivityTimer);
                uploadXhrs.current = uploadXhrs.current.filter(item => item !== xhr);
                if (uploadXhr.current === xhr) {
                  uploadXhr.current = uploadXhrs.current[uploadXhrs.current.length - 1] || null;
                }
                activeProgress.delete(part.partNumber);
                updateProgress();
              };

              const finish = (callback: () => void) => {
                if (settled) return;
                settled = true;
                cleanup();
                callback();
              };

              const resetTimer = () => {
                if (inactivityTimer !== undefined) window.clearTimeout(inactivityTimer);
                inactivityTimer = window.setTimeout(() => {
                  inactivityTimedOut = true;
                  xhr.abort();
                }, 180000);
              };

              xhr.open("PUT", part.url);
              xhr.timeout = 0;
              xhr.upload.onprogress = event => {
                resetTimer();
                if (event.lengthComputable) {
                  activeProgress.set(part.partNumber, event.loaded);
                  updateProgress();
                  setMessage(`Uploading ${knownParts.size} of ${totalParts} parts completed; ${part.partNumber} is in progress.`);
                }
              };
              xhr.onload = () => {
                if (xhr.status < 200 || xhr.status >= 300) {
                  finish(() => reject(new Error(`Part ${part.partNumber} failed (HTTP ${xhr.status}).`)));
                  return;
                }
                // ETag exposure is optional across browsers. The server verifies
                // every uploaded part directly with Backblaze during completion.
                const responseEtag = xhr.getResponseHeader("ETag") || "";
                finish(() => resolve(responseEtag));
              };
              xhr.onerror = () => finish(() => reject(new Error(`Network error uploading part ${part.partNumber}.`)));
              xhr.ontimeout = () => finish(() => reject(new Error(`Upload timed out for part ${part.partNumber}.`)));
              xhr.onabort = () => finish(() => reject(new Error(
                cancelRequested.current ? "Upload cancelled." :
                inactivityTimedOut ? `Part ${part.partNumber} stalled for too long.` :
                `Part ${part.partNumber} was interrupted.`
              )));
              resetTimer();
              xhr.send(chunk);
            });

            uploadedParts = uploadedParts.filter(item => item.partNumber !== part.partNumber);
            uploadedParts.push({ partNumber: part.partNumber, etag });
            knownParts.add(part.partNumber);
            completedBytes.value += chunk.size;
            activeProgress.delete(part.partNumber);
            updateProgress();
            setMessage(`Uploaded ${knownParts.size} of ${totalParts} parts.`);
            return;
          } catch (error) {
            lastError = error instanceof Error ? error : new Error("Part upload failed.");
            if (cancelRequested.current) throw lastError;
            if (attempt < 3) {
              setMessage(`Retrying part ${part.partNumber} (${attempt + 2}/4)...`);
              await new Promise(resolve => window.setTimeout(resolve, Math.min(1000 * (2 ** attempt), 8000)));
            }
          }
        }

        throw lastError || new Error(`Part ${part.partNumber} failed after retries.`);
      };

      // Three workers upload separate parts concurrently.
      let nextPart = 0;
      let workerFailed = false;
      let workerError: unknown = null;

      const worker = async () => {
        while (!workerFailed && !cancelRequested.current) {
          const index = nextPart++;
          if (index >= partsToUpload.length) return;
          try {
            await uploadOnePart(partsToUpload[index]);
          } catch (error) {
            workerFailed = true;
            workerError = error;
            return;
          }
        }
      };

      await Promise.all([worker(), worker(), worker()]);
      if (cancelRequested.current) throw new Error("Upload cancelled.");
      if (workerFailed) throw workerError;

      if (uploadedParts.length !== totalParts) {
        throw new Error(`Only ${uploadedParts.length} of ${totalParts} parts are confirmed. Resume to continue.`);
      }

      setUploading(false);
      setMessage("All parts uploaded. Verifying video and queueing processing...");

      const completeResponse = await fetchWithTimeout("/api/videos/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: initializedVideoId,
          uploadId: multipartUploadId,
          // If any browser ETag is hidden, let the server obtain and verify
          // the complete part manifest directly from Backblaze.
          parts: uploadedParts.every(part => Boolean(part.etag))
            ? uploadedParts.sort((a, b) => a.partNumber - b.partNumber)
            : [],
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

      window.localStorage.removeItem(RESUME_KEY);
      keepSession = false;
      setProgress(100);
      setMessage("Upload verified. Your video is processing; it will appear in Studio when ready. ID: " + complete.videoId);

      setTitle(""); setDescription(""); setHashtags(""); setCategory(""); setLanguage("");
      setVisibility("PUBLIC"); setRemixAllowed(false);
      setVideoTags(""); setCollaborators(""); setAudience("NOT_MADE_FOR_CHILDREN");
      setAgeRestricted(false); setPaidPromotion(false); setBrandPartnership(false);
      setAiDisclosure(false); setLicense("STANDARD"); setEmbeddingAllowed(true);
      setNotificationsEnabled(true); setCommentsEnabled(true);
      setRecordingDate(""); setRecordingLocation(""); setScheduledAt("");
      setFile(null); setUploadType("VIDEO"); setSubtitles([]); setChapters([]);
      setWizardStep(1);
      const input = document.getElementById("vt-video-file") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Upload failed.";

      if (cancelRequested.current && initializedVideoId) {
        try {
          const response = await fetchWithTimeout("/api/videos/upload/cancel", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ videoId: initializedVideoId, uploadId: multipartUploadId }),
          }, 30000);
          if (response.ok) {
            window.localStorage.removeItem(RESUME_KEY);
            keepSession = false;
            setMessage("Upload cancelled. The unfinished upload was marked for cleanup.");
          } else {
            setMessage("Cancellation could not be confirmed. The upload session may still be resumable.");
          }
        } catch {
          setMessage("Cancellation could not reach the server. The upload may still be resumable.");
        }
      } else if (initializedVideoId) {
        // Preserve the multipart session after network errors so Resume can continue it.
        keepSession = true;
        setMessage(`${errorMessage} Your uploaded parts are preserved. Reselect the same file and press Resume/Retry.`);
      } else {
        setMessage(errorMessage);
      }
    } finally {
      uploadXhrs.current.forEach(xhr => {
        try { xhr.abort(); } catch {}
      });
      uploadXhrs.current = [];
      uploadXhr.current = null;
      setUploading(false);
      cancelRequested.current = false;
      setBusy(false);
    }
  }

  function cancelUpload() {
    cancelRequested.current = true;
    uploadXhrs.current.forEach(xhr => {
      try { xhr.abort(); } catch {}
    });
    uploadXhr.current?.abort();
  }

  function advanceWizard() {
    if (busy) return;
    if (wizardStep === 1 && !file) {
      setMessage("Choose a video file before continuing.");
      return;
    }
    if (wizardStep === 2 && !title.trim()) {
      setMessage("Enter a video title before continuing.");
      return;
    }
    if (wizardStep === 2 && !description.trim()) {
      setMessage("Enter a video description before continuing.");
      return;
    }
    setMessage("");
    setWizardStep(current => Math.min(4, current + 1));
  }

  return (
    <form onSubmit={event => {
      if (wizardStep < 4) {
        event.preventDefault();
        advanceWizard();
      } else {
        void upload(event);
      }
    }} className="grid gap-4 md:grid-cols-2">
      <div className="md:col-span-2 rounded-xl border border-white/10 bg-[#090f1d] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-white">Upload workflow</p>
          <p className="text-xs text-slate-400">Step {wizardStep} of 4</p>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2" aria-label="Upload steps">
          {["Media", "Details", "Permissions", "Review"].map((name, index) => (
            <div key={name} className="min-w-0">
              <div className={`h-1.5 rounded-full ${wizardStep >= index + 1 ? "bg-cyan-300" : "bg-slate-700"}`} />
              <p className={`mt-2 truncate text-[11px] ${wizardStep === index + 1 ? "font-semibold text-cyan-200" : "text-slate-400"}`}>{name}</p>
            </div>
          ))}
        </div>
      </div>
      {wizardStep === 1 && <>
      <label className="text-sm text-slate-300 md:col-span-2">Content type
        <select value={uploadType} onChange={e => setUploadType(e.target.value as "VIDEO" | "SHORT")} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="VIDEO">Long-form video</option>
          <option value="SHORT">Short</option>
        </select>
        <span className="text-[11px] text-slate-500">Choose where this upload will appear in Studio.</span>
      </label>

      <label className="text-sm text-slate-300 md:col-span-2">Video file <span className="text-red-300">*</span>
        <input id="vt-video-file" required type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e => {
          const selected = e.target.files?.[0] ?? null;
          if (selected && selected.size > MAX_VIDEO_SIZE) {
            setFile(null);
            setMessage("The maximum upload size is 7 GB per video.");
            e.target.value = "";
            return;
          }
          setFile(selected);
        }} className="mt-2 block w-full rounded-lg border border-dashed border-white/20 bg-[#090f1d] p-4 text-sm text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-cyan-300 file:px-3 file:py-2 file:font-semibold file:text-slate-950" />
        <span className="text-[11px] text-slate-500">MP4, WebM or MOV · Maximum 7 GB per video. Maximum duration: 3 hours. Uploads go directly to your verified storage bucket.</span>
        <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs leading-5 text-slate-400 md:col-span-2">
          <p className="font-semibold text-slate-200">Video upload guide</p>
          <p>Recommended: MP4 with H.264 or H.265. Compress your video before uploading when needed.</p>
          <p className="mt-2 font-semibold text-slate-200">Approximate duration of an 8 GB video file (reference only)</p>
          <ul className="ml-4 list-disc">
            <li>720p compressed: 6–12 hours</li>
            <li>1080p compressed: 3–6 hours</li>
            <li>1080p high bitrate: 1 hr 36 min–3 hours</li>
            <li>4K compressed: 48 min–2 hours</li>
            <li>4K high bitrate: 24–48 minutes</li>
          </ul>
          <p className="mt-2">Important: the 8 GB estimates are educational examples, not an upload allowance. VIEWERS TUBE allows up to 7 GB and 3 hours per video. Actual duration depends on bitrate, codec, frame rate and audio quality.</p>
        </div>
      </label>
      </>}
      {wizardStep === 2 && <>
      <label className="text-sm text-slate-300 md:col-span-2">{uploadType === "SHORT" ? "Short title" : "Video title"} <span className="text-red-300">*</span>
        <input required maxLength={180} value={title} onChange={e => setTitle(e.target.value)} placeholder="Add a clear, descriptive title" className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white outline-none focus:border-cyan-300/60" />
      </label>

      <label className="text-sm text-slate-300 md:col-span-2">Description <span className="text-red-300">*</span>
        <textarea required maxLength={20000} rows={6} value={description} onChange={e => setDescription(e.target.value)} placeholder="Tell viewers what your video is about. You can include useful links. Avoid sharing private personal information." className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white outline-none focus:border-cyan-300/60" />
        <span className="text-[11px] text-slate-500">{description.length.toLocaleString()}/20,000 characters</span>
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
        <input
          type="text"
          list="vt-video-category-options"
          value={category}
          onChange={e => setCategory(e.target.value)}
          maxLength={100}
          placeholder="Search or enter a custom category"
          className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white"
        />
        <datalist id="vt-video-category-options">
          {[...new Set([...VIDEO_CATEGORIES, ...categories])].map(x => <option key={x} value={x} />)}
        </datalist>
      </label>

      <label className="text-sm text-slate-300">Video language
        <select value={language} onChange={e => setLanguage(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="">Auto / not specified</option>
          <option value="en">English</option><option value="ur">Urdu</option><option value="ar">Arabic</option><option value="hi">Hindi</option><option value="pa">Punjabi</option><option value="ps">Pashto</option><option value="sd">Sindhi</option><option value="bn">Bengali</option>
        </select>
      </label>

      </>}
      {wizardStep === 4 && <>
      <label className="text-sm text-slate-300">Visibility
        <select value={visibility} onChange={e => setVisibility(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
          <option value="PUBLIC">Public</option><option value="UNLISTED">Unlisted</option><option value="PRIVATE">Private</option>
        </select>
      </label>

      <label className="text-sm text-slate-300">Schedule publishing (optional)
        <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} min={scheduleMin || undefined} className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white" />
        <span className="text-[11px] text-slate-500">Leave blank to publish as soon as processing is complete. Scheduled videos stay private until release.</span>
      </label>

      <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-[#090f1d] p-4">
        <h3 className="font-semibold text-cyan-200">Review before upload</h3>
        <dl className="mt-3 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Content type</dt><dd>{uploadType === "SHORT" ? "Short" : "Video"}</dd></div>
          <div><dt className="text-xs text-slate-500">Selected file</dt><dd className="break-all">{file?.name || "No file selected"}</dd></div>
          <div><dt className="text-xs text-slate-500">Title</dt><dd className="break-words">{title || "Not entered"}</dd></div>
          <div><dt className="text-xs text-slate-500">Visibility</dt><dd>{visibility}</dd></div>
          <div><dt className="text-xs text-slate-500">Subtitles</dt><dd>{subtitles.length} track(s)</dd></div>
          <div><dt className="text-xs text-slate-500">Chapters</dt><dd>{chapters.length}</dd></div>
          <div><dt className="text-xs text-slate-500">Schedule</dt><dd>{scheduledAt || "After processing"}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-400">The video will be uploaded and verified before processing. Scheduled videos remain unavailable until their release time.</p>
      </section>

      </>}
      {wizardStep === 3 && <>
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

      <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-[#090f1d] p-4">
        <h3 className="font-semibold text-cyan-200">Publishing details and permissions</h3>
        <p className="mt-1 text-xs text-slate-400">These settings are saved with your video.</p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm text-slate-300">Video tags (separate from hashtags)
            <textarea value={videoTags} onChange={e => setVideoTags(e.target.value)}
              maxLength={6500} rows={3} placeholder="Enter tags separated by commas or new lines"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white" />
          </label>
          <label className="text-sm text-slate-300">Collaborators
            <textarea value={collaborators} onChange={e => setCollaborators(e.target.value)}
              maxLength={2020} rows={3} placeholder="Creator names, separated by commas or new lines"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white" />
          </label>

          <label className="text-sm text-slate-300">Audience
            <select value={audience} onChange={e => setAudience(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
              <option value="NOT_MADE_FOR_CHILDREN">Not made for children</option>
              <option value="MADE_FOR_CHILDREN">Made for children</option>
            </select>
          </label>
          <label className="text-sm text-slate-300">Copyright license
            <select value={license} onChange={e => setLicense(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white">
              <option value="STANDARD">Standard license</option>
              <option value="CC_BY">Creative Commons — Attribution</option>
              <option value="CC_BY_SA">Creative Commons — Attribution-ShareAlike</option>
              <option value="CC_BY_NC">Creative Commons — Attribution-NonCommercial</option>
              <option value="CC0">CC0 — Public domain dedication</option>
            </select>
          </label>

          <label className="text-sm text-slate-300">Recording date
            <input type="date" value={recordingDate} onChange={e => setRecordingDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white" />
          </label>
          <label className="text-sm text-slate-300">Recording location
            <input list="vt-recording-location-options" value={recordingLocation}
              onChange={e => setRecordingLocation(e.target.value)}
              maxLength={160} placeholder="Type or select a recording location"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#090f1d] p-3 text-white" />
            <datalist id="vt-recording-location-options">
              <option value="Karachi, Sindh, Pakistan" />
              <option value="Buffer Zone, Sector 15-A, Sector 15A2, 3rd Road, R852, Karachi, Sindh, Pakistan" />
            </datalist>
            <span className="mt-1 block text-[11px] text-slate-500">
              Optional. Choose a suggestion or enter your own location. Check this field before publishing.
            </span>
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            ["age", "Age-restricted content", ageRestricted, setAgeRestricted],
            ["paid", "Contains paid promotion", paidPromotion, setPaidPromotion],
            ["brand", "Brand partnership", brandPartnership, setBrandPartnership],
            ["ai", "AI-generated or altered content", aiDisclosure, setAiDisclosure],
            ["embed", "Allow embedding", embeddingAllowed, setEmbeddingAllowed],
            ["notify", "Notify subscribers", notificationsEnabled, setNotificationsEnabled],
            ["comments", "Allow comments", commentsEnabled, setCommentsEnabled],
          ].map(([key, label, checked, setter]) => (
            <label key={String(key)} className="flex items-center gap-3 rounded-lg border border-white/10 p-3 text-sm text-slate-300">
              <input type="checkbox" checked={Boolean(checked)}
                onChange={e => (setter as (value: boolean) => void)(e.target.checked)}
                className="h-4 w-4 accent-cyan-400" />
              {String(label)}
            </label>
          ))}
        </div>
      </section>

      </>}
      {wizardStep === 2 && <>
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



      </>}
      <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3">
        <button type="button" disabled={busy || wizardStep === 1}
          onClick={() => { setMessage(""); setWizardStep(current => Math.max(1, current - 1)); }}
          className="rounded-lg border border-white/15 px-5 py-3 text-sm text-slate-200 disabled:opacity-40">
          Back
        </button>

        {wizardStep < 4 && (
          <button type="button" disabled={busy} onClick={advanceWizard}
            className="rounded-lg bg-cyan-300 px-6 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
            Continue
          </button>
        )}

        {wizardStep === 4 && (
          <div className="w-full">
            <button type="submit" disabled={busy || !file}
              className="rounded-lg bg-cyan-300 px-6 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? "Uploading…" : uploadType === "SHORT" ? "Upload Short" : "Upload Video"}
            </button>

            {busy && progress > 0 && (
              <div className="mt-3 w-full" aria-live="polite">
                <div className="h-3 w-full overflow-hidden rounded-full bg-slate-700">
                  <div className="h-full rounded-full bg-cyan-300 transition-[width] duration-150"
                    style={{ width: `${progress}%` }} />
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
        )}
      </div>
    </form>
  );
}
