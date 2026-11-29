"use client";

import { useState } from "react";

type Props = {
  accountType: "ADMIN" | "CREATOR";
  currentEmail: string;
};

export function IdentityUpdatePanel({ accountType, currentEmail }: Props) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [code, setCode] = useState("");
  const [emailPending, setEmailPending] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordCurrent, setPasswordCurrent] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const title = accountType === "ADMIN"
    ? "Admin Identity Updates"
    : "Creator Identity Updates";

  async function submit(path: string, payload: Record<string, string>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Request failed.");
      setMessage(result.message || "Completed successfully.");
      return result;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function requestEmailCode() {
    if (newEmail.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()) {
      setMessage("The new email addresses do not match.");
      return;
    }
    const result = await submit("/api/identity-update/email-request", {
      currentPassword,
      newEmail,
      confirmEmail,
    });
    if (result?.ok) setEmailPending(true);
  }

  async function confirmNewEmail() {
    const result = await submit("/api/identity-update/email-confirm", { code });
    if (result?.ok) {
      setEmailPending(false);
      setNewEmail("");
      setConfirmEmail("");
      setCode("");
      setCurrentPassword("");
    }
  }

  async function changePassword() {
    if (newPassword !== confirmPassword) {
      setMessage("The new passwords do not match.");
      return;
    }
    const result = await submit("/api/identity-update/password", {
      currentPassword: passwordCurrent,
      newPassword,
      confirmPassword,
    });
    if (result?.ok) {
      setPasswordCurrent("");
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  return (
    <section className="my-8 rounded-2xl border border-white/10 bg-slate-900/60 p-5 text-white">
      <p className="text-xs font-semibold tracking-[0.2em] text-sky-300">
        VIEWERS TUBE · ACCOUNT SECURITY
      </p>
      <h2 className="mt-2 text-2xl font-bold">{title}</h2>
      <p className="mt-1 text-sm text-slate-300">
        Your existing recovery page remains unchanged.
      </p>

      <div className="mt-5 rounded-xl bg-slate-800/80 p-4">
        <h3 className="font-semibold">Change {accountType === "ADMIN" ? "Admin" : "Creator"} Login Email</h3>
        <p className="mt-1 text-sm text-slate-300">
          Update the login email of your existing account. Your account ID and content remain associated with this account.
        </p>
        <label className="mt-4 block text-sm">Current login email</label>
        <input readOnly value={currentEmail} className="mt-1 w-full rounded-lg border border-white/10 bg-slate-950 p-3 text-slate-300" />
        <label className="mt-3 block text-sm">Current password</label>
        <input type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-950 p-3" />
        <label className="mt-3 block text-sm">New email</label>
        <input type="email" autoComplete="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-950 p-3" />
        <label className="mt-3 block text-sm">Confirm new email</label>
        <input type="email" autoComplete="email" value={confirmEmail} onChange={e => setConfirmEmail(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-950 p-3" />
        <button disabled={busy || emailPending} onClick={requestEmailCode} className="mt-4 rounded-lg bg-sky-600 px-5 py-3 font-semibold disabled:opacity-50">
          {busy ? "Please wait…" : "Send verification code"}
        </button>
        {emailPending && (
          <div className="mt-4 border-t border-white/10 pt-4">
            <label className="block text-sm">Six-digit code sent to your new email</label>
            <input inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="mt-1 w-full rounded-lg bg-slate-950 p-3 tracking-widest" />
            <button disabled={busy || code.length !== 6} onClick={confirmNewEmail} className="mt-3 rounded-lg bg-emerald-600 px-5 py-3 font-semibold disabled:opacity-50">
              Verify and change email
            </button>
          </div>
        )}
      </div>

      <div className="mt-5 rounded-xl bg-slate-800/80 p-4">
        <h3 className="font-semibold">Change Password</h3>
        <p className="mt-1 text-sm text-slate-300">
          This is separate from email verification. Leave it untouched if you only want to change your email.
        </p>
        <label className="mt-4 block text-sm">Current password</label>
        <input type="password" autoComplete="current-password" value={passwordCurrent} onChange={e => setPasswordCurrent(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-950 p-3" />
        <label className="mt-3 block text-sm">New password (8–128 characters)</label>
        <input type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-950 p-3" />
        <label className="mt-3 block text-sm">Confirm new password</label>
        <input type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-950 p-3" />
        <button disabled={busy} onClick={changePassword} className="mt-4 rounded-lg bg-violet-600 px-5 py-3 font-semibold disabled:opacity-50">
          {busy ? "Please wait…" : "Change password"}
        </button>
      </div>

      {message && <p role="status" aria-live="polite" className="mt-4 rounded-lg bg-slate-800 p-3 text-sm">{message}</p>}

      <aside className="mt-5 rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
        <h3 className="font-semibold">Important: Third-party storage responsibility</h3>
        <p className="mt-2">Changing your VIEWERS TUBE login email or password does not change, transfer, reset, recover or delete your independently managed Backblaze account or its credentials.</p>
        <p className="mt-2">Your existing Backblaze connection and uploaded content remain associated with your existing VIEWERS TUBE account.</p>
        <p className="mt-2">You are responsible for maintaining access to your Backblaze account. If you lose access to Backblaze, you must contact Backblaze directly. If your storage credentials become invalid, you may need to reconnect your storage using the existing connection procedure.</p>
        <p className="mt-2">Backblaze account recovery and VIEWERS TUBE account recovery are separate responsibilities.</p>
      </aside>
    </section>
  );
}
