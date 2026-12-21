"use client";

import { useCallback, useEffect, useState } from "react";

type CaptionCue = {
  start: string;
  end: string;
  text: string;
};

type Subtitle = {
  languageCode: string;
  languageName: string;
  label: string;
  format: "SRT" | "VTT";
  content: string;
  isDefault: boolean;
  cues: CaptionCue[];
  cuesEdited: boolean;
};

type Chapter = {
  title: string;
  timestamp: string;
};

function formatTimestamp(ms: number) {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

function parseTimestamp(value: string): number | null {
  const match = value.trim().match(/^(?:(\d{1,2}):)?([0-5]?\d):([0-5]?\d)(?:\.(\d{1,3}))?$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number((match[4] || "").padEnd(3, "0"));
  return (((hours * 60 + minutes) * 60) + seconds) * 1000 + millis;
}


function parseSubtitleCues(content: string, format: "SRT" | "VTT"): CaptionCue[] {
  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const body = format === "VTT"
    ? normalized.replace(/^WEBVTT[^\n]*\n?/i, "")
    : normalized;

  return body.split(/\n\s*\n/).map(block => {
    const lines = block.trim().split("\n");
    const timingIndex = lines.findIndex(line => line.includes("-->"));
    if (timingIndex < 0) return null;

    const match = lines[timingIndex].trim().match(/^(\S+)\s+-->\s+(\S+)/);
    if (!match) return null;

    const start = match[1].replace(",", ".");
    const end = match[2].replace(",", ".");
    const text = lines.slice(timingIndex + 1).join("\n").trim();
    if (!text) return null;

    return { start, end, text };
  }).filter((cue): cue is CaptionCue => cue !== null);
}

function serializeSubtitleCues(cues: CaptionCue[], format: "SRT" | "VTT"): string {
  const blocks = cues.map((cue, index) => {
    const start = cue.start.trim().replace(",", ".");
    const end = cue.end.trim().replace(",", ".");
    const timing = format === "SRT"
      ? `${start.replace(".", ",")} --> ${end.replace(".", ",")}`
      : `${start} --> ${end}`;
    return `${format === "SRT" ? `${index + 1}\n` : ""}${timing}\n${cue.text.trim()}`;
  });

  return format === "VTT"
    ? `WEBVTT\n\n${blocks.join("\n\n")}${blocks.length ? "\n" : ""}`
    : blocks.join("\n\n");
}

const fieldClass = "mt-1 w-full rounded-lg border border-white/10 bg-[#101727] p-3 text-sm text-white";

export function VideoCaptionsEditor({ videoId }: { videoId: string }) {
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    for (const track of subtitles) {
      if (!track.cuesEdited) continue;
      for (const cue of track.cues) {
        const start = parseTimestamp(cue.start);
        const end = parseTimestamp(cue.end);
        if (start === null || end === null || end <= start || !cue.text.trim()) {
          setError("Every edited caption cue needs valid start/end timestamps, end after start, and non-empty text.");
          setSaving(false);
          return;
        }
      }
    }

    try {
      const response = await fetch(
        `/api/studio/videos/${encodeURIComponent(videoId)}/captions`,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load captions.");

      setSubtitles((data.subtitles || []).map((item: Omit<Subtitle, "cues" | "cuesEdited">) => ({
        ...item,
        cues: parseSubtitleCues(item.content, item.format),
        cuesEdited: false,
      })));
      setChapters((data.chapters || []).map((item: { title: string; startMs: number }) => ({
        title: item.title,
        timestamp: formatTimestamp(item.startMs),
      })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load captions.");
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Start the asynchronous initial captions fetch.
    void load();
  }, [load]);

  function updateSubtitle(index: number, patch: Partial<Subtitle>) {
    setSubtitles(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  function updateChapter(index: number, patch: Partial<Chapter>) {
    setChapters(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");

    const parsedChapters = chapters.map(chapter => ({
      title: chapter.title,
      startMs: parseTimestamp(chapter.timestamp),
    }));

    if (parsedChapters.some(chapter => chapter.startMs === null)) {
      setError("Use chapter timestamps in HH:MM:SS.mmm format.");
      setSaving(false);
      return;
    }

    for (let i = 1; i < parsedChapters.length; i++) {
      if ((parsedChapters[i].startMs as number) <= (parsedChapters[i - 1].startMs as number)) {
        setError("Chapter timestamps must be in strictly increasing order.");
        setSaving(false);
        return;
      }
    }

    try {
      const response = await fetch(
        `/api/studio/videos/${encodeURIComponent(videoId)}/captions`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subtitles: subtitles.map(track => ({
              ...track,
              content: track.cuesEdited
                ? serializeSubtitleCues(track.cues, track.format)
                : track.content,
            })),
            chapters: parsedChapters,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save captions.");

      setMessage(`Saved ${data.subtitleCount} subtitle track(s) and ${data.chapterCount} chapter(s).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save captions and chapters.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="md:col-span-2 rounded-xl border border-cyan-300/20 bg-black/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-semibold text-cyan-200">Captions and chapters</h4>
          <p className="mt-1 text-xs text-slate-400">Manage existing SRT/VTT tracks and video chapter markers.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || saving}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 disabled:opacity-50">
          Reload
        </button>
      </div>

      {loading ? <p className="py-4 text-sm text-slate-400">Loading saved captions and chapters…</p> : (
        <>
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-sm font-semibold text-white">Subtitle tracks ({subtitles.length}/10)</h5>
              <button type="button" disabled={subtitles.length >= 10}
                onClick={() => setSubtitles(current => [...current, {
                  languageCode: "en",
                  languageName: "English",
                  label: "English",
                  format: "VTT",
                  content: "WEBVTT\n\n",
                  isDefault: current.length === 0,
                  cues: [],
                  cuesEdited: false,
                }])}
                className="rounded-lg border border-cyan-300/30 px-3 py-2 text-xs text-cyan-200 disabled:opacity-40">
                Add subtitle track
              </button>
            </div>

            {subtitles.length === 0 && <p className="text-xs text-slate-500">No subtitle tracks saved.</p>}

            {subtitles.map((track, index) => (
              <div key={index} className="space-y-2 rounded-lg border border-white/10 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-xs text-slate-300">Language code
                    <input value={track.languageCode} maxLength={20}
                      onChange={e => updateSubtitle(index, { languageCode: e.target.value })}
                      className={fieldClass} placeholder="en" />
                  </label>
                  <label className="text-xs text-slate-300">Language name
                    <input value={track.languageName} maxLength={60}
                      onChange={e => updateSubtitle(index, { languageName: e.target.value })}
                      className={fieldClass} placeholder="English" />
                  </label>
                  <label className="text-xs text-slate-300">Track label
                    <input value={track.label} maxLength={80}
                      onChange={e => updateSubtitle(index, { label: e.target.value })}
                      className={fieldClass} placeholder="English captions" />
                  </label>
                  <label className="text-xs text-slate-300">File format
                    <select value={track.format}
                      onChange={e => {
                        const format = e.target.value as "SRT" | "VTT";
                        updateSubtitle(index, {
                          format,
                          cues: parseSubtitleCues(track.content, format),
                          cuesEdited: false,
                        });
                      }}
                      className={fieldClass}>
                      <option value="SRT">SRT</option>
                      <option value="VTT">WebVTT</option>
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={track.isDefault}
                    onChange={e => setSubtitles(current => current.map((item, i) => ({
                      ...item, isDefault: i === index ? e.target.checked : false,
                    })))}
                    className="accent-cyan-300" />
                  Default subtitle track
                </label>
                <div className="space-y-3 rounded-lg border border-cyan-300/20 bg-cyan-950/10 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-cyan-200">Structured caption cues ({track.cues.length})</p>
                      <p className="text-xs text-slate-400">Edit each cue's start, end and displayed text.</p>
                    </div>
                    <button type="button"
                      onClick={() => updateSubtitle(index, {
                        cues: parseSubtitleCues(track.content, track.format),
                        cuesEdited: true,
                      })}
                      className="rounded-lg border border-cyan-300/30 px-3 py-2 text-xs text-cyan-200">
                      Parse raw content
                    </button>
                  </div>
                  {track.cues.map((cue, cueIndex) => (
                    <div key={cueIndex} className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-2">
                      <label className="text-xs text-slate-300">Start timestamp
                        <input className={fieldClass} value={cue.start}
                          placeholder="00:00:01.000"
                          onChange={event => updateSubtitle(index, {
                            cuesEdited: true,
                            cues: track.cues.map((item, i) => i === cueIndex ? { ...item, start: event.target.value } : item),
                          })} />
                      </label>
                      <label className="text-xs text-slate-300">End timestamp
                        <input className={fieldClass} value={cue.end}
                          placeholder="00:00:04.000"
                          onChange={event => updateSubtitle(index, {
                            cuesEdited: true,
                            cues: track.cues.map((item, i) => i === cueIndex ? { ...item, end: event.target.value } : item),
                          })} />
                      </label>
                      <label className="text-xs text-slate-300 sm:col-span-2">Caption text
                        <textarea className={fieldClass} rows={2} value={cue.text}
                          onChange={event => updateSubtitle(index, {
                            cuesEdited: true,
                            cues: track.cues.map((item, i) => i === cueIndex ? { ...item, text: event.target.value } : item),
                          })} />
                      </label>
                      <button type="button"
                        onClick={() => updateSubtitle(index, {
                          cuesEdited: true,
                          cues: track.cues.filter((_, i) => i !== cueIndex),
                        })}
                        className="justify-self-start rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300">
                        Remove cue
                      </button>
                    </div>
                  ))}
                  <button type="button"
                    onClick={() => updateSubtitle(index, {
                      cuesEdited: true,
                      cues: [...track.cues, { start: "00:00:00.000", end: "00:00:05.000", text: "" }],
                    })}
                    className="rounded-lg border border-cyan-300/30 px-3 py-2 text-xs text-cyan-200">
                    Add caption cue
                  </button>
                  {track.cuesEdited && <p className="text-xs text-cyan-200">Cue edits will replace the raw file content when saved.</p>}
                </div>

                <label className="block text-xs text-slate-300">Subtitle file content (maximum 1 MB)
                  <textarea value={track.content} maxLength={1048576} rows={7}
                    onChange={e => updateSubtitle(index, {
                      content: e.target.value,
                      cues: parseSubtitleCues(e.target.value, track.format),
                      cuesEdited: false,
                    })}
                    className={`${fieldClass} font-mono text-xs`}
                    spellCheck={false} />
                </label>
                <button type="button" onClick={() => setSubtitles(current => current.filter((_, i) => i !== index))}
                  className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300">
                  Remove this track
                </button>
              </div>
            ))}
          </div>

          <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-sm font-semibold text-white">Video chapters ({chapters.length}/100)</h5>
              <button type="button" disabled={chapters.length >= 100}
                onClick={() => setChapters(current => [...current, { title: "", timestamp: "00:00:00.000" }])}
                className="rounded-lg border border-cyan-300/30 px-3 py-2 text-xs text-cyan-200 disabled:opacity-40">
                Add chapter
              </button>
            </div>

            {chapters.length === 0 && <p className="text-xs text-slate-500">No chapters saved.</p>}

            {chapters.map((chapter, index) => (
              <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_190px_auto]">
                <label className="text-xs text-slate-300">Chapter title
                  <input value={chapter.title} maxLength={120}
                    onChange={e => updateChapter(index, { title: e.target.value })}
                    className={fieldClass} placeholder="Introduction" />
                </label>
                <label className="text-xs text-slate-300">Timestamp (HH:MM:SS.mmm)
                  <input value={chapter.timestamp}
                    onChange={e => updateChapter(index, { timestamp: e.target.value })}
                    className={fieldClass} placeholder="00:01:30.000" />
                </label>
                <button type="button" onClick={() => setChapters(current => current.filter((_, i) => i !== index))}
                  className="rounded-lg border border-red-400/30 px-3 py-3 text-xs text-red-300">
                  Remove
                </button>
              </div>
            ))}
          </div>

          {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
          {message && <p role="status" className="mt-3 text-sm text-emerald-300">{message}</p>}

          <button type="button" onClick={() => void save()} disabled={saving || loading}
            className="mt-4 rounded-lg bg-cyan-300 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
            {saving ? "Saving captions…" : "Save captions and chapters"}
          </button>
          <p className="mt-2 text-[11px] text-slate-500">
            Saving updates the complete track and chapter list atomically. Removed items are deleted only when you save.
          </p>
        </>
      )}

      {error && loading && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </section>
  );
}
