"use client";

import { useState } from "react";

type AccountType = "ADMIN" | "CREATOR";

type RecoveryApiResponse = {
  error?: string;
  codes?: string[];
  confirmationToken?: string;
  warning?: string;
  message?: string;
};

async function readApiResponse(response: Response): Promise<RecoveryApiResponse> {
  const raw = await response.text();

  if (!raw.trim()) {
    throw new Error(`The server returned an empty response (HTTP ${response.status}).`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`The server returned an unexpected response format (HTTP ${response.status}).`);
  }

  const result = parsed as Record<string, unknown>;

  if (
    (result.error !== undefined && typeof result.error !== "string") ||
    (result.codes !== undefined &&
      (!Array.isArray(result.codes) || !result.codes.every((code) => typeof code === "string"))) ||
    (result.confirmationToken !== undefined && typeof result.confirmationToken !== "string") ||
    (result.warning !== undefined && typeof result.warning !== "string") ||
    (result.message !== undefined && typeof result.message !== "string")
  ) {
    throw new Error(`The server returned invalid response fields (HTTP ${response.status}).`);
  }

  return result as RecoveryApiResponse;
}


export function IdentityRecoveryCodes({ accountType }: { accountType: AccountType }) {
  const [codes, setCodes] = useState<string[]>([]);
  const [confirmationToken, setConfirmationToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function generate() {
    if (!window.confirm("Generate 10 new recovery codes? Your current active codes will remain valid until you store and activate this new set.")) return;
    setBusy(true); setError(""); setMessage(""); setCodes([]); setConfirmationToken("");
    try {
      const response = await fetch("/api/identity-recovery/codes", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountType }),
      });
      const result = await readApiResponse(response);
      if (!response.ok) throw new Error(result.error || "Could not generate recovery codes.");
      if (
        !Array.isArray(result.codes) ||
        result.codes.length !== 10 ||
        !result.codes.every((code) => typeof code === "string") ||
        typeof result.confirmationToken !== "string" ||
        typeof result.warning !== "string"
      ) {
        throw new Error("The server returned incomplete recovery-code data. Please try again.");
      }

      setCodes(result.codes);
      setConfirmationToken(result.confirmationToken);
      setMessage(result.warning);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not generate recovery codes.");
    } finally { setBusy(false); }
  }

  async function activate() {
    if (!confirmationToken || !window.confirm("Have you safely stored all 10 codes offline? Activating this set invalidates your previous unused codes.")) return;
    setConfirming(true); setError("");
    try {
      const response = await fetch("/api/identity-recovery/codes/confirm", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountType, confirmationToken }),
      });
      const result = await readApiResponse(response);
      if (!response.ok) throw new Error(result.error || "Could not activate recovery codes.");
      if (typeof result.message !== "string") {
        throw new Error("The server did not confirm recovery-code activation.");
      }

      setMessage(result.message);
      setConfirmationToken("");
      setCodes([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not activate recovery codes.");
    } finally { setConfirming(false); }
  }

  return (
    <section id="identity-recovery-codes" className="mt-6 rounded-xl border border-amber-300/30 bg-amber-300/5 p-5">
      <h2 className="font-semibold text-amber-100">Offline recovery codes</h2>
      <p className="mt-2 text-sm text-slate-300">Generate these while you can still sign in. Each code works once. New codes remain pending until you confirm they are safely stored offline; your current active codes remain valid until then.</p>
      <button type="button" onClick={generate} disabled={busy || confirming} className="mt-4 rounded-lg border border-amber-300/40 px-4 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-300/10 disabled:opacity-50">{busy ? "Generating…" : "Generate 10 recovery codes"}</button>
      {message && <p role="status" className="mt-3 text-sm text-amber-100">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      {codes.length > 0 && (
        <div className="mt-4 rounded-lg border border-white/10 bg-black/30 p-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-amber-200">Shown once — store offline now</p>
          <pre className="grid grid-cols-1 gap-2 whitespace-pre-wrap break-all font-mono text-sm text-white sm:grid-cols-2">{codes.join("\n")}</pre>
          <button type="button" onClick={() => navigator.clipboard.writeText(codes.join("\n"))} className="mt-4 rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950">Copy all codes</button>
          <button type="button" onClick={activate} disabled={confirming || !confirmationToken} className="mt-4 ml-2 rounded-lg border border-emerald-300/50 px-4 py-2 text-sm font-semibold text-emerald-200 disabled:opacity-50">{confirming ? "Activating…" : "I've safely stored my codes — Activate this set"}</button>
          <p className="mt-3 text-xs text-slate-400">Do not leave this page until you have securely saved the codes and confirmed activation. Pending codes cannot be used for recovery.</p>
        </div>
      )}
    </section>
  );
}
