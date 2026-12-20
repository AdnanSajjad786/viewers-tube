import Link from "next/link";

export const metadata = {
  title: 'Creator Guidelines | Viewers Tube',
  description: 'Review creator publishing requirements, content standards, upload guidance, moderation rules, and appeals on Viewers Tube.',
  alternates: { canonical: '/creator-guidelines' },
};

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


        <section className="mt-8 rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
                Creator upload standards
              </p>
              <h2 className="mt-2 text-xl font-bold text-cyan-100">
                Video Upload Requirements &amp; Format Guide
              </h2>
            </div>
            <span className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-xs font-semibold text-cyan-200">
              Upload guide
            </span>
          </div>

          <p className="mt-3 text-sm leading-6 text-slate-300">
            Review these requirements before uploading. Preparing your video in
            a supported format and within the platform limits helps provide a
            smoother upload and publishing experience.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-xs font-medium text-slate-400">Maximum file size</p>
              <p className="mt-1 text-2xl font-bold text-white">7 GB</p>
              <p className="mt-1 text-xs text-slate-400">Per video upload</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-xs font-medium text-slate-400">Maximum duration</p>
              <p className="mt-1 text-2xl font-bold text-white">3 hours</p>
              <p className="mt-1 text-xs text-slate-400">Per video</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <p className="text-xs font-medium text-slate-400">Recommended format</p>
              <p className="mt-1 text-2xl font-bold text-white">MP4</p>
              <p className="mt-1 text-xs text-slate-400">H.264 or H.265 video</p>
            </div>
          </div>

          <h3 className="mt-6 font-semibold text-cyan-100">
            Approximate video-duration estimates for an 8 GB file
          </h3>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            The following figures are illustrative estimates. Actual duration
            depends on bitrate, codec, frame rate, audio settings and content.
          </p>

          <div className="mt-3 overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[440px] text-left text-sm">
              <thead className="bg-white/[0.06] text-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Video quality</th>
                  <th className="px-4 py-3 font-semibold">Approximate duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-slate-300">
                <tr><td className="px-4 py-3">720p compressed</td><td className="px-4 py-3">6–12 hours</td></tr>
                <tr><td className="px-4 py-3">1080p compressed</td><td className="px-4 py-3">3–6 hours</td></tr>
                <tr><td className="px-4 py-3">1080p high bitrate</td><td className="px-4 py-3">1 hour 36 minutes–3 hours</td></tr>
                <tr><td className="px-4 py-3">4K compressed</td><td className="px-4 py-3">48 minutes–2 hours</td></tr>
                <tr><td className="px-4 py-3">4K high bitrate</td><td className="px-4 py-3">24–48 minutes</td></tr>
              </tbody>
            </table>
          </div>

          <div className="mt-5 rounded-xl border border-amber-300/25 bg-amber-300/5 p-4">
            <h3 className="font-semibold text-amber-100">Important upload-limit clarification</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              VIEWERS TUBE currently accepts videos up to 7 GB in size and
              3 hours in duration. The 8 GB figures above are reference
              estimates only; they do not increase or replace the platform&apos;s
              upload limit. Compress or re-encode your video before uploading
              when necessary to balance visual quality and file size.
            </p>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-violet-400/30 bg-violet-400/5 p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
            Planning your upload
          </p>
          <h2 className="mt-2 text-xl font-bold text-violet-100">
            Estimated Upload &amp; Publication Times
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            The estimates below illustrate how long a 7 GiB video may take to
            upload and become available after processing. They assume a stable
            connection that consistently achieves the stated upload speed and
            successful video transcoding.
          </p>

          <div className="mt-5 overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead className="bg-white/[0.06] text-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Upload speed</th>
                  <th className="px-4 py-3 font-semibold">Estimated upload time</th>
                  <th className="px-4 py-3 font-semibold">Estimated time until publication</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-slate-300">
                <tr><td className="px-4 py-3 font-medium text-white">5 Mbps</td><td className="px-4 py-3">3 hours 20 minutes</td><td className="px-4 py-3">4–6 hours</td></tr>
                <tr><td className="px-4 py-3 font-medium text-white">10 Mbps</td><td className="px-4 py-3">1 hour 40 minutes</td><td className="px-4 py-3">2.5–4 hours</td></tr>
                <tr><td className="px-4 py-3 font-medium text-white">20 Mbps</td><td className="px-4 py-3">50 minutes</td><td className="px-4 py-3">1.5–3 hours</td></tr>
                <tr><td className="px-4 py-3 font-medium text-white">50 Mbps</td><td className="px-4 py-3">20 minutes</td><td className="px-4 py-3">45–90 minutes</td></tr>
                <tr><td className="px-4 py-3 font-medium text-white">100 Mbps</td><td className="px-4 py-3">10 minutes</td><td className="px-4 py-3">30–60 minutes</td></tr>
              </tbody>
            </table>
          </div>

          <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-4">
            <h3 className="font-semibold text-violet-100">How to interpret these estimates</h3>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
              <li>Upload estimates assume the connection sustains the listed upload speed throughout the transfer.</li>
              <li>Actual upload time can increase because of network congestion, Wi-Fi interference, connection interruptions or retries.</li>
              <li>Publication time also includes server-side processing and transcoding.</li>
              <li>Processing duration varies with video codec, resolution, server capacity and the current transcoding workload.</li>
            </ul>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-400">
            These figures are planning estimates, not guaranteed completion
            times. Your video becomes available according to successful upload,
            validation and processing.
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
