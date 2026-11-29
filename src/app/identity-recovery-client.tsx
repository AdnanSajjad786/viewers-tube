"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type AccountType = "ADMIN" | "CREATOR";

export function IdentityRecoveryClient({ accountType }: { accountType: AccountType }) {
  const [email, setEmail] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [stage, setStage] = useState<"prove" | "replace" | "complete">("prove");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/identity-recovery/start", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountType, email, code: recoveryCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Recovery could not be started.");
      setStage("replace");
      setMessage("Your recovery code was accepted. This restricted recovery session is valid for 15 minutes.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Recovery could not be started.");
    } finally { setBusy(false); }
  }

  async function requestVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/identity-recovery/email-request", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountType, newEmail }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not send the verification code.");
      setChallengeId(result.challengeId);
      setMessage(result.message || "Verification code sent.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send the verification code.");
    } finally { setBusy(false); }
  }

  async function confirmEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/identity-recovery/email-confirm", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountType, challengeId, code: verificationCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Email change could not be completed.");
      setStage("complete");
      setMessage(result.message || "Email updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Email change could not be completed.");
    } finally { setBusy(false); }
  }

  const title = accountType === "ADMIN" ? "Admin Identity Recovery" : "Creator Identity Recovery";
  const backHref = "/login";

  return (
    <main className="min-h-screen bg-[#080b13] px-5 py-12 text-white">
      <div className="mx-auto max-w-xl">
        <Link href={backHref} className="text-sm text-cyan-300 hover:underline">← Back to sign in</Link>
        <section className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-7 shadow-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">VIEWERS TUBE · ACCOUNT SECURITY</p>
          <h1 className="mt-3 text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-sm text-slate-400">Recover access using a previously generated, single-use offline recovery code. Your old mailbox is not used to prove ownership.</p>

          {stage === "prove" && (
            <>
              <section className="mt-6 rounded-xl border border-amber-300/30 bg-amber-300/5 p-5">
                <h2 className="font-semibold text-amber-100">Prepare your recovery codes before you lose access</h2>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  Your offline recovery code is used when your registered mailbox is blocked, unavailable, or compromised.
                  You do not receive this code by email. Generate it in advance while you can still sign in.
                </p>
                <h3 className="mt-4 font-semibold text-white">How to get your recovery codes</h3>
                <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-300">
                  <li>Sign in to your VIEWERS TUBE account.</li>
                  <li>Open Account Settings using the link below.</li>
                  <li>Find Offline Recovery Codes and select Generate / replace recovery codes.</li>
                  <li>Generate your set of 10 codes and save them securely offline.</li>
                  <li>Keep a copy somewhere independent of your email account. Never share the codes.</li>
                </ol>
                <Link href="/account#identity-recovery-codes"
                  className="mt-4 inline-flex rounded-lg border border-amber-300/40 px-4 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-300/10">
                  Open Account Settings — Generate Recovery Codes →
                </Link>
                <h3 className="mt-5 font-semibold text-white">Security checks we must verify</h3>
                <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
                  <li>Recovery codes can be generated before account lockout.</li>
                  <li>Codes are displayed once and can be safely stored offline.</li>
                  <li>A blocked old mailbox does not prevent recovery-code verification.</li>
                  <li>Each recovery code works only once.</li>
                  <li>The independent recovery email provider verifies the replacement address.</li>
                  <li>Failed email delivery never changes the existing login email.</li>
                </ul>
                <p className="mt-4 text-xs leading-5 text-amber-100/80">
                  Important: Generating a replacement set invalidates previously unused codes.
                  Store the new set safely before leaving this screen. If you are already locked out
                  and never saved a recovery code, this offline method cannot establish ownership.
                </p>
              </section>
              <form onSubmit={submit} className="mt-7 space-y-4">
              <label className="block text-sm">Existing account email
                <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-cyan-400" placeholder="Your registered email" />
              </label>
              <label className="block text-sm">Unused recovery code
                <input required value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} autoComplete="off" className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-mono outline-none focus:border-cyan-400" placeholder="Paste one offline recovery code" />
              </label>
              <button disabled={busy} className="w-full rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-slate-950 disabled:opacity-60">{busy ? "Verifying…" : "Verify recovery code"}</button>
              </form>
            </>
          )}

          {stage === "replace" && (
            <div className="mt-7 space-y-5">
              <form onSubmit={requestVerification} className="space-y-4">
                <label className="block text-sm">New email address
                  <input required type="email" autoComplete="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-cyan-400" placeholder="new-address@example.com" />
                </label>
                <button disabled={busy} className="w-full rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-slate-950 disabled:opacity-60">{busy ? "Sending…" : "Send verification code to new email"}</button>
              </form>
              {challengeId && (
                <form onSubmit={confirmEmail} className="space-y-4 border-t border-white/10 pt-5">
                  <label className="block text-sm">Six-digit code sent to the new address
                    <input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-mono tracking-[0.3em] outline-none focus:border-cyan-400" placeholder="000000" />
                  </label>
                  <button disabled={busy} className="w-full rounded-xl bg-emerald-400 px-5 py-3 font-semibold text-slate-950 disabled:opacity-60">{busy ? "Confirming…" : "Verify new email and finish"}</button>
                </form>
              )}
            </div>
          )}

          {stage === "complete" && (
            <div className="mt-7 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-5">
              <h2 className="font-semibold text-emerald-200">Email successfully changed</h2>
              <p className="mt-2 text-sm text-slate-200">All existing login sessions were signed out. Sign in with your new email address and your existing password.</p>
              <Link href="/login" className="mt-4 inline-flex rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-slate-950">Go to sign in →</Link>
            </div>
          )}

          {message && <p role="status" className="mt-5 rounded-lg bg-cyan-400/10 p-3 text-sm text-cyan-100">{message}</p>}
          {error && <p role="alert" className="mt-5 rounded-lg bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
          <p className="mt-6 text-xs leading-5 text-slate-500">Recovery codes must be generated and stored offline before account access is lost. Verification of a replacement address uses a separately configured recovery email provider. If that provider is unavailable, your existing account email remains unchanged.</p>
        </section>
      </div>
    </main>
  );
}
