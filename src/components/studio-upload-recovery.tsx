"use client";

import { useRef, useState } from "react";

type ResumePart = { partNumber: number; url: string };
type CompletedPart = { partNumber: number; etag: string };

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const data: unknown = await response.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The server returned an invalid response.");
  }
  return data as Record<string, unknown>;
}

function putPart(part: ResumePart, file: File, partSize: number): Promise<string> {
  const start = (part.partNumber - 1) * partSize;
  const chunk = file.slice(start, Math.min(start + partSize, file.size));
  if (!chunk.size) return Promise.reject(new Error("Invalid file section for upload."));

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", part.url);
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Upload part ${part.partNumber} failed (HTTP ${xhr.status}).`));
        return;
      }
      resolve(xhr.getResponseHeader("ETag") || "");
    };
    xhr.onerror = () => reject(new Error(`Network error uploading part ${part.partNumber}.`));
    xhr.ontimeout = () => reject(new Error(`Upload part ${part.partNumber} timed out.`));
    xhr.timeout = 0;
    xhr.send(chunk);
  });
}

export function StudioUploadRecovery({
  videoId,
  onComplete,
}: {
  videoId: string;
  onComplete: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState(0);

  async function recover(file: File) {
    if (busy) return;
    setBusy(true);
    setProgress(0);
    setMessage("Checking the existing upload session...");

    try {
      const resumeResponse = await fetch("/api/videos/upload/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ videoId }),
      });
      const resumed = await readJson(resumeResponse);
      if (!resumeResponse.ok) {
        throw new Error(typeof resumed.error === "string" ? resumed.error : "Could not resume this upload.");
      }

      const fileSize = Number(resumed.fileSize);
      const partSize = Number(resumed.partSize);
      const totalParts = Number(resumed.totalParts);
      const contentType = typeof resumed.contentType === "string" ? resumed.contentType : "";

      if (!Number.isSafeInteger(fileSize) || file.size !== fileSize) {
        throw new Error("This file's size does not match the original upload. Choose the exact original file.");
      }
      if (file.type && contentType && file.type !== contentType) {
        throw new Error("This file's type does not match the original upload.");
      }
      if (!Number.isSafeInteger(partSize) || partSize <= 0 ||
          !Number.isSafeInteger(totalParts) || totalParts < 1 ||
          !Array.isArray(resumed.missingParts) ||
          !Array.isArray(resumed.completedParts)) {
        throw new Error("The storage server returned invalid recovery details.");
      }

      const missing = resumed.missingParts as ResumePart[];
      const completed = resumed.completedParts as CompletedPart[];
      if (!missing.every(part =>
        Number.isSafeInteger(part.partNumber) && typeof part.url === "string"
      ) || !completed.every(part =>
        Number.isSafeInteger(part.partNumber) && typeof part.etag === "string"
      )) {
        throw new Error("The storage server returned invalid part details.");
      }

      const parts = [...completed];
      let done = completed.length;
      setProgress(Math.round(done / totalParts * 100));

      for (const part of missing) {
        setMessage(`Resuming upload: sending part ${part.partNumber} of ${totalParts}...`);
        const etag = await putPart(part, file, partSize);
        parts.push({ partNumber: part.partNumber, etag });
        done++;
        setProgress(Math.round(done / totalParts * 100));
      }

      if (parts.length !== totalParts) {
        throw new Error(`Only ${parts.length} of ${totalParts} parts are confirmed. Retry recovery.`);
      }

      setMessage("Verifying the completed file and queueing processing...");
      const completeResponse = await fetch("/api/videos/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          videoId,
          parts: parts.every(part => !!part.etag)
            ? parts.sort((a, b) => a.partNumber - b.partNumber)
            : [],
        }),
      });
      const completedData = await readJson(completeResponse);
      if (!completeResponse.ok) {
        throw new Error(typeof completedData.error === "string"
          ? completedData.error
          : "The uploaded file could not be verified.");
      }

      setProgress(100);
      setMessage("Upload verified. Transcoding has been queued.");
      onComplete();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Recovery failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2" onClick={event => event.stopPropagation()}>
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="hidden"
        disabled={busy}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void recover(file);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="rounded-lg border border-cyan-300/40 bg-cyan-300/10 px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/20 disabled:opacity-50"
      >
        {busy ? "Resuming..." : "Resume Upload"}
      </button>
      {busy && (
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-cyan-300 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {message && <p role="status" className="max-w-xs text-[11px] text-slate-300">{message}</p>}
    </div>
  );
}
