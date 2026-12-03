"use client";

import { useRef, useState } from "react";

export function ProfilePictureUploader({
  initialImage,
  displayName,
}: {
  initialImage?: string | null;
  displayName: string;
}) {
  const [image, setImage] = useState(initialImage || "");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";

  async function upload(file?: File) {
    if (!file) return;
    setMessage("");

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage("The image must be smaller than 5 MB.");
      return;
    }

    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      const form = new FormData();
      form.set("image", file);
      const response = await fetch("/api/profile-image", {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setImage(result.image);
      setPreview("");
      setMessage("Profile picture updated.");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-slate-800 text-xl font-bold text-cyan-200">
        {preview || image ? (
          // User-uploaded image is served by the same-origin profile-image endpoint.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview || image} alt={`${displayName} profile`} className="h-full w-full object-cover" />
        ) : initials}
      </div>
      <div className="min-w-0">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            void upload(file);
            event.currentTarget.value = "";
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-4 py-2 text-sm font-semibold text-cyan-200 hover:bg-cyan-300/20 disabled:opacity-50"
        >
          {busy ? "Uploading…" : image ? "Change profile picture" : "Upload profile picture"}
        </button>
        <p className="mt-1 text-xs text-slate-400">JPEG, PNG or WebP · maximum 5 MB</p>
        {message && <p role="status" className="mt-2 max-w-sm text-xs text-slate-300">{message}</p>}
      </div>
    </div>
  );
}
