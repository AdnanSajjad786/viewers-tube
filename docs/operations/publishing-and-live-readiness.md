# VIEWERS TUBE publishing and live readiness

## Implemented in this patch

- Creator/admin-authorized timed video cards and end-screen video/link elements.
- Public playback endpoint returns elements only for ready, non-removed, public or unlisted videos whose schedule has arrived.
- Video element targets are validated before saving; external links must use HTTPS.
- Studio video edit form can schedule or reschedule a ready video. Scheduled content is kept private until released.
- `POST /api/cron/publish-scheduled` releases up to 100 due, ready videos per request and sends the creator publishing notification.
- Studio content listing uses the protected thumbnail endpoint when a generated thumbnail URL is not stored.
- Public watch-page metadata is withheld for removed, future-scheduled, private, or terminated-creator videos.

## Database rollout

Apply the new migration and regenerate both Prisma clients from the project root:

```bash
npx prisma migrate deploy
npx prisma generate
```

Do not deploy the application before the migration has been applied to the target database.

## Scheduled publishing service

Set a random `SCHEDULED_PUBLISH_SECRET` of at least 32 characters as a Cloudflare Worker secret. Never put its value in source control.

Configure a trusted external scheduler to send this request every minute:

```http
POST https://YOUR_WORKER_HOST/api/cron/publish-scheduled
Authorization: Bearer YOUR_SCHEDULED_PUBLISH_SECRET
```

The endpoint is intentionally not public without the bearer secret. A scheduler is not created automatically by this patch; without an external scheduled invocation, due videos remain private.

## Live streaming infrastructure still requiring deployment-specific configuration

The checked-in MediaMTX configuration is currently local-development oriented:
- its HTTP authorization callback points to `host.docker.internal:3001`;
- HLS and WebRTC CORS allow only localhost;
- WebRTC ICE advertised hosts are localhost/127.0.0.1;
- no TURN server is configured.

A production deployment needs a publicly reachable MediaMTX API, RTMP ingest (if OBS is required), HTTPS WHIP signaling, HLS playback, real public WebRTC ICE host(s) and preferably TURN for restrictive NAT/mobile networks. The MediaMTX authorization callback must reach the deployed app securely. Cloudflare Workers are not RTMP/WebRTC media servers.

The application supports these environment variable names, but this patch cannot invent their values:
- `MEDIAMTX_API_URL`
- `MEDIAMTX_RTMP_PUBLIC_URL`
- `MEDIAMTX_WHIP_PUBLIC_URL`
- `MEDIAMTX_HLS_PUBLIC_URL`

## Twitch and OneStream

The existing Twitch watch integration is an official-player embed, not creator OAuth account linking. Creator-specific OAuth requires a Twitch developer application, registered redirect URI, and securely stored client credentials.

No OneStream API/account integration is present in the supplied source. The private OneStream Studio URL is not a public player embed. A supported public Stream Player embed URL or official API credentials and documentation are required before a safe creator connection can be implemented.

## Publishing features not automatically provided by this patch

The existing source already contains video/Short upload, title/description/hashtags, category/language, audience and age settings, paid-promotion and brand/AI disclosures, recording metadata, licensing, embedding, notifications, remix/comment settings, playlists, subtitles/captions, chapters, podcasts, live and advertising panels, ownership-aware Studio listing, search, visibility filters, refresh and upload integrity checks.

The source does not currently provide an automatic copyright-detection provider, automated policy/moderation approval workflow, true draft status, publishing-history/rollback workflow, or a creator collaboration approval system. Copyright reporting and moderation reporting routes exist, but they are not equivalent to automatic detection or pre-publication review. Unsupported Studio tabs should remain clearly marked unavailable until their backing workflows exist.
