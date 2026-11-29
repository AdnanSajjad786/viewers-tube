import Link from "next/link";

export default function CreatorGuidelinesPage() {
  return (
    <main className="min-h-screen bg-[#080b13] px-5 py-12 text-white">
      <article className="mx-auto max-w-3xl">
        <Link href="/account" className="text-sm text-cyan-300 hover:text-cyan-200">
          ← Back to your account
        </Link>

        <header className="mt-8">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-300">
            Viewers Tube
          </p>
          <h1 className="mt-3 text-3xl font-bold">Creator Guidelines</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            These guidelines explain the rules for publishing content as a
            Viewers Tube Creator. Please review them regularly.
          </p>
        </header>

        <section className="mt-8 rounded-2xl border border-amber-300/30 bg-amber-300/5 p-6">
          <h2 className="text-xl font-bold text-amber-100">
            Important: Prepare your recovery codes before you lose access
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            Offline recovery codes are your backup if your registered email is blocked, unavailable, or compromised. Generate and activate them while you can still sign in.
          </p>
          <h3 className="mt-4 font-semibold text-amber-100">What you must verify</h3>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            <li>Generate recovery codes before a lockout occurs.</li>
            <li>Each set is displayed once and must be stored securely offline.</li>
            <li>A blocked old mailbox does not prevent recovery-code verification.</li>
            <li>Each recovery code can be used only once.</li>
            <li>A replacement email must be verified through the independent recovery email provider.</li>
            <li>Failed email delivery must never change your existing login email.</li>
          </ul>
          <h3 className="mt-4 font-semibold text-amber-100">How to prepare your recovery codes</h3>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-300">
            <li>Sign in to VIEWERS TUBE.</li>
            <li>Open your account security and recovery settings.</li>
            <li>Select Generate 10 recovery codes.</li>
            <li>Save or print all 10 codes securely offline.</li>
            <li>Confirm activation only after safely storing the new set.</li>
            <li>Keep a copy independent of your email and never share the codes.</li>
          </ol>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            New codes remain pending until you confirm they are safely stored. Your previous active codes remain valid until confirmation; activation then invalidates the previous unused set.
          </p>
          <p className="mt-4">
            <Link href="/account#identity-recovery-codes" className="font-semibold text-amber-200 underline">
              Open account recovery settings
            </Link>
          </p>
        </section>

        <section className="mt-8 rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-6">
          <h2 className="text-xl font-bold text-cyan-200">
            Viewers Tube Creator Agreement
          </h2>
          <p className="mt-3 text-sm text-slate-300">
            By registering as a Creator, you agree to follow these rules:
          </p>
          <ul className="mt-4 list-disc space-y-3 pl-5 text-sm leading-6 text-slate-300">
            <li>No nudity, pornography, or sexually explicit material.</li>
            <li>No obscene, excessively profane, abusive, threatening, or harassing content.</li>
            <li>No hate, exploitation, child sexual abuse material, or promotion of violence.</li>
            <li>No illegal material, scams, impersonation, spam, or deliberately misleading content.</li>
            <li>Only upload content you own or are legally authorized to publish.</li>
            <li>Respect privacy, intellectual property, applicable laws, and other people&apos;s rights.</li>
            <li>Do not evade moderation, suspensions, or account restrictions using another account.</li>
            <li>Peaceful political opinions and debate are allowed. Hate, threats, intimidation, harassment, targeted abuse, incitement to violence, and deliberately deceptive political content presented as fact may be moderated.</li>
            <li>Provide truthful account and profile information. Deliberate identity fraud or impersonation may result in account termination after evidence-based review. Names, email addresses, or assumptions about gender alone are not proof of fraud.</li>
          </ul>
          <p className="mt-5 border-t border-white/10 pt-4 text-xs text-slate-400">
            Agreement version: VIEWERS_TUBE_CREATOR_2026_02
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-6">
          <h2 className="text-xl font-bold">Strikes and suspensions</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            Confirmed violations can result in video removal and Creator
            upload suspensions:
          </p>
          <ul className="mt-4 space-y-3 text-sm text-slate-300">
            <li className="rounded-lg bg-black/20 p-3">First strike — 7-day suspension</li>
            <li className="rounded-lg bg-black/20 p-3">Second strike — 14-day suspension</li>
            <li className="rounded-lg bg-black/20 p-3">Third strike — 30-day suspension</li>
            <li className="rounded-lg bg-black/20 p-3">Fourth strike — termination of Creator privileges</li>
          </ul>
          <p className="mt-4 text-sm leading-6 text-slate-400">
            You will receive a notice and may appeal a strike. Reports or
            automated detection alone do not establish a violation;
            enforcement requires confirmation under the platform&apos;s
            moderation process. Serious violations, deliberate identity fraud, or repeated abuse may result in account termination after review. You will receive notice of an enforcement decision and may appeal it.
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-6">
          <h2 className="text-xl font-bold">Moderation and appeals</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            <li>Read the moderation notice carefully if you receive a decision.</li>
            <li>Follow the appeal instructions provided with that notice.</li>
            <li>Explain clearly why you believe the decision should be reviewed.</li>
            <li>Do not use another account to evade a restriction or suspension.</li>
          </ul>
          <p className="mt-4 text-sm text-slate-400">
            Uploading remains subject to Creator eligibility and any active
            restrictions on your account.
          </p>
        </section>

        <div className="mt-8">
          <Link href="/account" className="inline-flex rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-300">
            Return to Creator dashboard
          </Link>
        </div>
      </article>
    </main>
  );
}
