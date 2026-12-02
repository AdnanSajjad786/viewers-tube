# VIEWERS TUBE — Fixes 4–9 release readiness

This implementation extends the existing Studio workflow. It does not claim that external integrations are configured.

## Fix 4 — Unified publishing
Existing Studio entry points remain authoritative: Videos/Shorts, Live, Podcasts, Promotions, Posts, Playlists and Collaborations. Video-specific metadata remains on the video editor. Podcast, live and promotion metadata stays in its dedicated workflow; do not duplicate video-only fields onto unrelated content types.

## Fix 5 — Video publishing details
The video editor persists title, description, hashtags, independent searchable tags, thumbnail URL, category, playlist assignment, audience, age restriction, paid-promotion and brand-partnership disclosures, AI disclosure, collaborator credits, chapters, language, subtitles, recording date/location, licence, embedding, notifications, remix and comments settings.

Collaborator credits are display names only. They do not invite or verify platform accounts. Thumbnail URLs must be HTTPS or the platform's generated thumbnail route. A blank thumbnail uses the generated fallback.

Age-restricted playback requires a signed-in account with a date of birth indicating age 18 or older. Owner/admin preview is retained. This is a product access check, not legal identity verification. Comments are disabled for videos marked made for children.

## Fix 6 — Video elements
Subtitle, chapter and end-screen/card management uses the existing subtitle/chapter/element APIs and Studio editors. Verify real playback in supported browsers after migration and deployment.

## Fix 7 — Publishing checks
Upload file-type/size checks, storage integrity checks and existing moderation/reporting foundations remain in place. Automated copyright fingerprinting and external policy moderation are not included: they require a configured rights-management/moderation provider and credentials. Do not display an automated copyright-clearance claim without such a provider.

## Fix 8 — Publishing and scheduling
Scheduled release uses `/api/cron/publish-scheduled`, protected by `SCHEDULED_PUBLISH_SECRET` (minimum 32 characters). Configure a trusted external scheduler to POST every minute with `Authorization: Bearer <secret>`. Publishing visibility/schedule changes are recorded in `VideoPublishingEvent`; Studio can restore the latest unused prior publishing state. A database backup is required before applying migrations.

## Fix 9 — Studio and content library
The existing owner/admin scoped listing, editing, playlists, search/filter and workspace APIs remain in use. Verify creator isolation, admin access, thumbnail fallback, save/refresh behavior and mobile layout against the production database.

## Required local release sequence
1. Back up the production database.
2. Run `npx prisma validate`.
3. Run `npx prisma migrate deploy` against the intended database.
4. Run `npx prisma generate`.
5. Run ESLint, `npx tsc --noEmit`, and `npm run build`.
6. Configure scheduler secret and external scheduler.
7. Test public, unlisted, private, age-restricted, made-for-children, embedded, scheduled and rollback flows using test accounts.
8. Deploy only after explicit operator approval.

No Git commit, push, deployment, database migration, external broadcast or external service activation is performed by this patch.
