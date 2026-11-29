"use client";

import { useState } from "react";

const launchCommand =
  "cd /home/adnan/viewers-tube/web && /home/adnan/.local/bin/agy";

export function AntigravityWorkspace() {
  const [task, setTask] = useState("");
  const [copied, setCopied] = useState("");

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label + " copied.");
    } catch {
      setCopied("Clipboard unavailable. Select and copy the text manually.");
    }
  }

  const instructions = [
    "You are working on VIEWERS TUBE.",
    "Project directory: /home/adnan/viewers-tube/web",
    "AI workspace: /home/adnan/viewers-tube/ai",
    "Preserve all existing user modifications.",
    "Inspect dependencies before changing files.",
    "Use the smallest safe changes and focused tests.",
    "Do not deploy, migrate databases, restart services, or use paid APIs without explicit approval.",
    "Do not bypass permission prompts or use --dangerously-skip-permissions.",
    task.trim() ? "CURRENT TASK:\n" + task.trim() : "",
  ].filter(Boolean).join("\n\n");

  return (
    <section className="mt-6 rounded-2xl border border-violet-300/25 bg-[#100e20] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">✦</span>
            <h2 className="text-lg font-bold text-violet-100">Antigravity Workspace</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Local engineering agent · Google account remains in its official environment
          </p>
        </div>
        <span className="rounded-full border border-emerald-300/30 px-3 py-1 text-xs text-emerald-200">
          CLI installed
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/25 p-3">
          <p className="text-xs font-semibold text-slate-300">Local agent</p>
          <p className="mt-2 text-sm text-white">Antigravity CLI (agy)</p>
          <p className="mt-1 break-all text-xs text-slate-500">
            /home/adnan/.local/bin/agy
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/25 p-3">
          <p className="text-xs font-semibold text-slate-300">Project workspace</p>
          <p className="mt-2 break-all text-sm text-white">/home/adnan/viewers-tube/web</p>
          <p className="mt-1 text-xs text-slate-500">VIEWERS TUBE development directory</p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3">
        <p className="text-xs font-semibold text-slate-300">Launch Antigravity locally</p>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-black/40 p-3 text-xs text-emerald-200">
          {launchCommand}
        </pre>
        <button type="button" onClick={() => void copy(launchCommand, "Launch command")}
          className="mt-3 rounded-lg bg-violet-300 px-4 py-2 text-xs font-bold text-slate-950">
          Copy launch command
        </button>
      </div>

      <div className="mt-4">
        <label htmlFor="agy-workspace-task" className="text-xs font-semibold text-slate-300">
          Engineering task
        </label>
        <textarea id="agy-workspace-task" value={task} onChange={e => setTask(e.target.value)}
          maxLength={10000} rows={4}
          placeholder="Describe what you want Antigravity to work on in VIEWERS TUBE..."
          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm text-white outline-none focus:border-violet-300/50" />
        <button type="button" onClick={() => void copy(instructions, "Engineering instructions")}
          className="mt-2 rounded-lg border border-violet-300/30 px-4 py-2 text-xs font-semibold text-violet-100">
          Copy task and project instructions
        </button>
      </div>

      {copied && <p role="status" className="mt-3 text-xs text-emerald-200">{copied}</p>}

      <p className="mt-4 text-xs leading-5 text-slate-500">
        This workspace prepares and transfers instructions. The agent runs separately
        through its supported local CLI. Usage remains subject to Google&apos;s quota.
        No embedded consumer login, automated account switching or background agent connection.
      </p>
    </section>
  );
}
