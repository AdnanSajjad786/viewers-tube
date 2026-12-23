import Link from "next/link";
import { MemberPageHeader, MemberPageFooter } from "@/components/member-page-chrome";
import { WatchPageActions } from "./watch-page-actions";
import { WatchInteractions } from "./watch-interactions";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { NativeVideoPlayer } from "./native-video-player";
import { NativeLivePlayer } from "./native-live-player";
import { FamilyLiveInvite } from "./family-live-invite";
import { EmptyWatchPlayer } from "./empty-watch-player";
import type { Metadata } from "next";
import WatchDiscoveryPanel from "./watch-discovery-panel";

const SITE_ORIGIN = (() => {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  try {
    const parsed = new URL(configured || "https://web.adnansajjadnew786.workers.dev");
    return parsed.protocol === "https:" ? parsed.origin : "https://web.adnansajjadnew786.workers.dev";
  } catch {
    return "https://web.adnansajjadnew786.workers.dev";
  }
})();

function nativeWatchUrl(id: string) {
  return `${SITE_ORIGIN}/watch?provider=viewers_tube&id=${encodeURIComponent(id)}`;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const provider = (params.provider || "").toLowerCase().trim();
  // Prisma cuid() IDs are 25 characters and begin with "c".
  const nativeId =
    typeof params.id === "string" && /^c[a-z0-9]{24}$/i.test(params.id)
      ? params.id
      : null;

  if (provider !== "viewers_tube" || !nativeId) {
    return {
      alternates: { canonical: `${SITE_ORIGIN}/watch` },
      title: "Watch videos | Viewers Tube",
      robots: { index: false, follow: true },
    };
  }

  const video = await prisma.video.findUnique({
    where: { id: nativeId },
    select: {
      title: true,
      description: true,
      thumbnailUrl: true,
      status: true,
      visibility: true,
      scheduledAt: true,
      removedAt: true,
      channel: {
        select: {
          name: true,
          owner: { select: { creatorTerminatedAt: true } },
        },
      },
    },
  });

  const publicReady = !!video &&
    video.status === "READY" &&
    video.visibility === "PUBLIC" &&
    video.removedAt === null &&
    (!video.scheduledAt || video.scheduledAt <= new Date()) &&
    video.channel.owner.creatorTerminatedAt === null;

  if (!video || video.removedAt !== null) {
    return {
      title: "Video unavailable | Viewers Tube",
      robots: { index: false, follow: false },
    };
  }

  const canonical = nativeWatchUrl(nativeId);
  const description = (video.description || `Watch ${video.title} on Viewers Tube.`).slice(0, 300);
  const image = video.thumbnailUrl
    ? video.thumbnailUrl.startsWith("/")
      ? `${SITE_ORIGIN}${video.thumbnailUrl}`
      : video.thumbnailUrl
    : undefined;

  return {
    title: `${video.title} | Viewers Tube`,
    description,
    alternates: { canonical },
    robots: {
      index: publicReady,
      follow: publicReady,
      googleBot: {
        index: publicReady,
        follow: publicReady,
        "max-video-preview": -1,
        "max-image-preview": "large",
      },
    },
    openGraph: {
      type: "website",
      url: canonical,
      title: video.title,
      description,
      siteName: "Viewers Tube",
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: video.title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}


type SearchParams = {
  provider?: string;
  id?: string;
  title?: string;
  creator?: string;
  embed?: string;
  familyInvite?: string;
  stream?: string;
  autoplay?: string;
};

function getPlayer(providerInput: string, idInput: string) {
  const provider = providerInput.toLowerCase().trim();
  const rawId = idInput.trim();

  if (provider === "twitch") {
    if (!/^[A-Za-z0-9_]{1,25}$/.test(rawId)) return null;
    const channel = encodeURIComponent(rawId);
    const parent = "web.adnansajjadnew786.workers.dev";

    return {
      name: "Twitch",
      embed: `https://player.twitch.tv/?channel=${channel}&parent=${parent}&autoplay=false&muted=true`,
      original: `https://www.twitch.tv/${channel}`,
    };
  }

  if (provider === "youtube") {
    if (!/^[A-Za-z0-9_-]{11}$/.test(rawId)) return null;
    return {
      name: "YouTube",
      embed: `https://www.youtube-nocookie.com/embed/${rawId}`,
      original: `https://www.youtube.com/watch?v=${rawId}`,
    };
  }

  if (provider === "vimeo") {
    const match = rawId.match(/(?:videos\/)?(\d{5,15})/);
    if (!match) return null;
    return {
      name: "Vimeo",
      embed: `https://player.vimeo.com/video/${match[1]}`,
      original: `https://vimeo.com/${match[1]}`,
    };
  }

  if (provider === "dailymotion") {
    if (!/^[A-Za-z0-9]{5,20}$/.test(rawId)) return null;
    return {
      name: "Dailymotion",
      embed: `https://www.dailymotion.com/embed/video/${rawId}`,
      original: `https://www.dailymotion.com/video/${rawId}`,
    };
  }

  if (provider === "terabox") {
    if (!/^[A-Za-z0-9_-]{5,80}$/.test(rawId)) return null;
    return {
      name: "TeraBox",
      embed: `https://dm.terabox.app/sharing/link?surl=${encodeURIComponent(rawId)}&clearCache=1`,
      original: `https://1024terabox.com/s/1${rawId}`,
    };
  }

  return null;
}

export default async function WatchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const provider = (params.provider || "").toLowerCase().trim();
  // Prisma cuid() IDs are 25 characters and begin with "c".
  const nativeId =
    typeof params.id === "string" && /^c[a-z0-9]{24}$/i.test(params.id)
      ? params.id
      : null;
  const nativeVideo = provider === "viewers_tube" && nativeId
    ? await prisma.video.findUnique({
        where: { id: nativeId },
        select: {
          id: true,
          title: true,
          description: true,
          thumbnailUrl: true,
          category: true,
          language: true,
          createdAt: true,
          ageRestricted: true,
          embeddingAllowed: true,
          paidPromotion: true,
          brandPartnership: true,
          aiDisclosure: true,
          collaborators: true,
          status: true,
          visibility: true,
          scheduledAt: true,
          removedAt: true,
          channel: { select: {
            id: true,
            name: true,
            owner: { select: { id: true, role: true, creatorCommentsEnabled: true, creatorTerminatedAt: true } },
          } },
        },
      })
    : null;

  const viewerSession = (nativeVideo || (provider === "viewers_tube_live" && nativeId)) ? await auth.api.getSession({ headers: await headers() }) : null;
  const viewerAccount = viewerSession?.user?.id
    ? await prisma.user.findUnique({
        where: { id: viewerSession.user.id },
        select: { dateOfBirth: true, role: true },
      })
    : null;
  const viewerBirthDate = viewerAccount?.dateOfBirth ? new Date(viewerAccount.dateOfBirth) : null;
  const viewerAge = viewerBirthDate && !Number.isNaN(viewerBirthDate.getTime())
    ? (() => {
        const now = new Date();
        let age = now.getFullYear() - viewerBirthDate.getFullYear();
        if (now.getMonth() < viewerBirthDate.getMonth() ||
            (now.getMonth() === viewerBirthDate.getMonth() && now.getDate() < viewerBirthDate.getDate())) age -= 1;
        return age;
      })()
    : null;
  const isVideoOwner = !!(viewerSession?.user?.id && nativeVideo &&
    nativeVideo.channel.owner.id === viewerSession.user.id);
  const ageGateBlocked = !!nativeVideo?.ageRestricted &&
    viewerAge !== null && viewerAge < 18 && !isVideoOwner && viewerAccount?.role !== "ADMIN";
  const ageGateUnverified = !!nativeVideo?.ageRestricted &&
    viewerAge === null && !isVideoOwner && viewerAccount?.role !== "ADMIN";
  const embedBlocked = params.embed === "1" && !!nativeVideo && !nativeVideo.embeddingAllowed;

  const nativeLive = provider === "viewers_tube_live" && nativeId
    ? await prisma.liveStream.findUnique({
        where: { id: nativeId },
        select: {
          id: true,
          title: true,
          visibility: true,
          enabled: true,
          channel: { select: { name: true, userId: true } },
        },
      })
    : null;

  const nativeLiveOwner = Boolean(
    nativeLive && viewerSession?.user?.id &&
    nativeLive.channel.userId === viewerSession.user.id
  );
  const nativeLiveAdmin = viewerSession?.user?.role === "ADMIN";

  const acceptedLiveInvite = nativeLive &&
    nativeLive.visibility === "PRIVATE" &&
    viewerSession?.user?.id &&
    !nativeLiveOwner && !nativeLiveAdmin
      ? await prisma.liveStreamInvite.findFirst({
          where: {
            streamId: nativeLive.id,
            acceptedById: viewerSession.user.id,
            acceptedAt: { not: null },
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        })
      : null;

  const nativeReady = nativeVideo?.status === "READY" &&
    nativeVideo.visibility !== "PRIVATE" &&
    nativeVideo.removedAt === null &&
    (!nativeVideo.scheduledAt || nativeVideo.scheduledAt <= new Date()) &&
    nativeVideo.channel.owner.creatorTerminatedAt === null;
  const nativeLiveReady = !!nativeLive &&
    nativeLive.enabled &&
    (nativeLive.visibility === "PUBLIC" ||
      nativeLiveOwner || nativeLiveAdmin || !!acceptedLiveInvite);

  const player = getPlayer(provider, params.id || "");
  const title = (nativeReady ? nativeVideo.title
    : nativeLiveReady ? nativeLive.title
    : params.title || "Video").slice(0, 200);
  const creator = (nativeReady ? nativeVideo.channel.name
    : nativeLiveReady ? nativeLive.channel.name
    : params.creator || "").slice(0, 120);

  return (
    <>
    <MemberPageHeader variant="account" />
    <main className="watch-page" style={{ minHeight: "100vh", background: "#080b12", color: "#f5f7fb", padding: "32px 5%", fontFamily: "Arial, sans-serif" }}>
      <Link href="/" style={{ color: "#9ba9ff", textDecoration: "none" }}>← Back to Viewers Tube</Link>
      <Link href="/library" style={{ color: "#70e5ed", textDecoration: "none", marginLeft: 18 }}>Browse Viewers Tube Library →</Link>
      <div className="watch-content" style={{ maxWidth: 1100, margin: "28px auto" }}>
        <h1 className="watch-page-title" style={{ fontSize: "clamp(21px, 3vw, 32px)", margin: "20px 0 8px", lineHeight: 1.25 }}>
          Watch videos
        </h1>
        <WatchDiscoveryPanel />
        {params.familyInvite && params.stream ? (
          <FamilyLiveInvite token={params.familyInvite} streamId={params.stream} />
        ) : (!params.id && (!provider || provider === "viewers_tube")) ? (
          <EmptyWatchPlayer />
        ) : provider === "viewers_tube_live" ? (
          nativeLiveReady && nativeLive ? (
            <NativeLivePlayer streamId={nativeLive.id} />
          ) : (
            <p style={{ marginTop: 24, color: "#ffb5b5" }}>
              This VIEWERS TUBE live broadcast is unavailable or has ended.
            </p>
          )
        ) : provider === "viewers_tube" ? (
          embedBlocked ? (
            <p style={{ marginTop: 24, color: "#ffb5b5" }}>The creator has disabled embedded playback for this video.</p>
          ) : ageGateBlocked || ageGateUnverified ? (
            <p style={{ marginTop: 24, color: "#ffcf8a" }}>
              This video is age-restricted. {ageGateUnverified ? "Sign in with an account that has a verified date of birth to continue." : "You must be at least 18 to watch this video."}
            </p>
          ) : nativeReady && nativeVideo ? (
            <>
              <NativeVideoPlayer videoId={nativeVideo.id} autoplay={params.autoplay === "1"} />
              <p style={{ color: "#aab2c5", lineHeight: 1.6, marginTop: 18 }}>
                Playing a Viewers Tube video from its creator&apos;s private storage connection.
              </p>
            </>
          ) : (
            <>
              <EmptyWatchPlayer />
              <p style={{ marginTop: 16, color: "#ffb5b5" }}>
                This Viewers Tube video is unavailable, private, or still processing.
              </p>
            </>
          )
        ) : player ? (
          <>
            {player.name === "TeraBox" ? (
              <div style={{ padding: 28, background: "#151c2b", borderRadius: 14 }}>
                <h2>TeraBox video</h2>
                <p style={{ color: "#aab2c5", margin: "12px 0 20px" }}>
                  {player.name} playback opens on its official external video site.
                </p>
                <a
                  href={player.original}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-block",
                    padding: "12px 20px",
                    borderRadius: 9,
                    background: "#70e5ed",
                    color: "#07111a",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Open {player.name} video ↗
                </a>

              </div>
            ) : (
            <>
            <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 14, overflow: "hidden" }}>
              <iframe
                src={player.embed}
                title={title}
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
            <p style={{ color: "#aab2c5", lineHeight: 1.6, marginTop: 18 }}>
              Playing through the official {player.name} player. The video remains hosted by its original owner. Some videos may not allow embedding.
            </p>

            </>
            )}
          </>
        ) : (
          <>
            <EmptyWatchPlayer />
            <p style={{ marginTop: 16, color: "#ffb5b5" }}>
              This video link or provider is not supported. Return to Viewers Tube and select another video.
            </p>
          </>
        )}
        <section className="watch-video-information">
          <h2 style={{ fontSize: "clamp(21px, 3vw, 32px)", margin: "24px 0 8px", lineHeight: 1.25 }}>
            {title}
          </h2>
          {creator && <p style={{ color: "#aab2c5", margin: "0 0 12px" }}>{creator}</p>}
          {nativeReady && nativeVideo && nativeVideo.collaborators.length > 0 && (
            <p style={{ color: "#aab2c5", fontSize: 13, margin: "8px 0" }}>
              In collaboration with: {nativeVideo.collaborators.join(", ")}
            </p>
          )}
          {nativeReady && nativeVideo && (nativeVideo.paidPromotion || nativeVideo.brandPartnership || nativeVideo.aiDisclosure) && (
            <div aria-label="Video disclosures" style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0", color: "#f5d58a", fontSize: 13 }}>
              {nativeVideo.paidPromotion && <span>Paid promotion</span>}
              {nativeVideo.brandPartnership && <span>Brand partnership</span>}
              {nativeVideo.aiDisclosure && <span>AI-generated or altered content</span>}
            </div>
          )}
          {nativeReady && nativeVideo && nativeVideo.visibility === "PUBLIC" && (
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: JSON.stringify({
                  "@context": "https://schema.org",
                  "@type": "VideoObject",
                  name: nativeVideo.title,
                  description: nativeVideo.description || `Watch ${nativeVideo.title} on Viewers Tube.`,
                  ...(nativeVideo.thumbnailUrl
                    ? { thumbnailUrl: [nativeVideo.thumbnailUrl.startsWith("/")
                        ? `${SITE_ORIGIN}${nativeVideo.thumbnailUrl}`
                        : nativeVideo.thumbnailUrl] }
                    : {}),
                  uploadDate: nativeVideo.createdAt.toISOString(),
                  ...(nativeVideo.language ? { inLanguage: nativeVideo.language } : {}),
                  ...(nativeVideo.category ? { genre: nativeVideo.category } : {}),
                  url: nativeWatchUrl(nativeVideo.id),
                  embedUrl: nativeWatchUrl(nativeVideo.id),
                }).replace(/</g, "\\u003c"),
              }}
            />
          )}
          <WatchPageActions
            title={title}
            videoId={nativeReady && nativeVideo ? nativeVideo.id : undefined}
            shareUrl={nativeReady && nativeVideo
              ? nativeWatchUrl(nativeVideo.id)
              : `${SITE_ORIGIN}/watch?provider=${encodeURIComponent(provider)}&id=${encodeURIComponent(params.id || "")}`}
          />
          {nativeReady && nativeVideo && !ageGateBlocked && !ageGateUnverified && !embedBlocked && (
            <WatchInteractions
              videoId={nativeVideo.id}
              title={title}
              creator={creator}
              description={nativeVideo.description}
              commentsEnabled={nativeVideo.channel.owner.creatorCommentsEnabled}
            />
          )}
        </section>
      </div>
    </main>
    <MemberPageFooter />
    </>
  );
}
