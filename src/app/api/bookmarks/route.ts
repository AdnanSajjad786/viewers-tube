import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROVIDERS = [
  "VIEWERS_TUBE",
  "YOUTUBE",
  "VIMEO",
  "DAILYMOTION",
  "OTHER",
] as const;

type Provider = (typeof PROVIDERS)[number];

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: PRIVATE_HEADERS,
  });
}

async function signedInUser() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  return session?.user?.id ?? null;
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function safeHttpsUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

function providerFromUrl(url: URL): Provider | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtu.be" ||
    host === "youtube-nocookie.com"
  ) return "YOUTUBE";

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    return "VIMEO";
  }

  if (
    host === "dailymotion.com" ||
    host === "dai.ly" ||
    host === "geo.dailymotion.com"
  ) return "DAILYMOTION";

  return null;
}

function externalSourceKey(provider: Provider, url: URL) {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const id = url.searchParams.get("v");

  if (provider === "YOUTUBE") {
    const videoId =
      host === "youtu.be"
        ? path.split("/").filter(Boolean)[0]
        : id || path.match(/\/(?:shorts|embed|live)\/([^/]+)/)?.[1];

    if (videoId) return `YOUTUBE:${videoId}`;
  }

  if (provider === "VIMEO") {
    const idMatch = path.match(/\/(\d+)(?:\/|$)/);
    if (idMatch) return `VIMEO:${idMatch[1]}`;
  }

  if (provider === "DAILYMOTION") {
    const idMatch =
      path.match(/\/video\/([^/?]+)/) ||
      path.match(/^\/([^/?]+)$/);

    if (idMatch) return `DAILYMOTION:${idMatch[1]}`;
  }

  return `${provider}:${url.origin}${path}`;
}

function validCollection(value: unknown) {
  const name = cleanText(value, 60);
  return name || "Watch later";
}

export async function GET(request: NextRequest) {
  try {
    const userId = await signedInUser();
    if (!userId) return json({ error: "Please sign in to view bookmarks." }, 401);

    const collection = cleanText(
      request.nextUrl.searchParams.get("collection"),
      60,
    );

    const search = cleanText(request.nextUrl.searchParams.get("q"), 120);
    const limit = Math.min(
      Math.max(Number(request.nextUrl.searchParams.get("limit")) || 100, 1),
      200,
    );

    const bookmarks = await prisma.bookmark.findMany({
      where: {
        userId,
        ...(collection ? { collectionName: collection } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: "insensitive" } },
                { creator: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return json({ bookmarks });
  } catch (error) {
    console.error("[bookmarks] GET failed:", error);
    return json({ error: "Unable to load bookmarks." }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await signedInUser();
    if (!userId) return json({ error: "Please sign in to save bookmarks." }, 401);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return json({ error: "Invalid bookmark request." }, 400);
    }

    const requestedProvider = cleanText(body.provider, 30);
    if (!PROVIDERS.includes(requestedProvider as Provider)) {
      return json({ error: "Unsupported video provider." }, 400);
    }

    const provider = requestedProvider as Provider;
    const title = cleanText(body.title, 300);
    const creator = cleanText(body.creator, 160) || "Unknown creator";
    const description = cleanText(body.description, 3000) || null;
    const collectionName = validCollection(body.collectionName);

    if (!title) return json({ error: "A video title is required." }, 400);

    let videoId: string | null = null;
    let externalVideoId: string | null = null;
    let canonicalUrl = "";
    let sourceKey = "";

    if (provider === "VIEWERS_TUBE") {
      videoId = cleanText(body.videoId, 100);

      if (!videoId) {
        return json({ error: "A Viewers Tube video ID is required." }, 400);
      }

      const video = await prisma.video.findFirst({
        where: {
          id: videoId,
          status: "READY",
          visibility: { in: ["PUBLIC", "UNLISTED"] },
          removedAt: null,
        },
        select: {
          id: true,
          title: true,
          description: true,
          thumbnailUrl: true,
        },
      });

      if (!video) {
        return json({ error: "This video is unavailable for bookmarking." }, 404);
      }

      canonicalUrl = cleanText(body.canonicalUrl, 2048);
      if (
        !canonicalUrl ||
        (!canonicalUrl.startsWith("/") && !safeHttpsUrl(canonicalUrl))
      ) {
        return json({ error: "A valid video link is required." }, 400);
      }

      sourceKey = `VIEWERS_TUBE:${video.id}`;

      const result = await prisma.bookmark.upsert({
        where: {
          userId_sourceKey: { userId, sourceKey },
        },
        create: {
          userId,
          provider,
          sourceKey,
          videoId: video.id,
          title: video.title,
          creator,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          canonicalUrl,
          collectionName,
        },
        update: {
          collectionName,
          title: video.title,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          canonicalUrl,
        },
      });

      return json({ bookmark: result, saved: true }, 201);
    }

    const url = safeHttpsUrl(body.canonicalUrl);
    if (!url) {
      return json({ error: "A valid HTTPS video URL is required." }, 400);
    }

    const detectedProvider = providerFromUrl(url);
    if (!detectedProvider || detectedProvider !== provider) {
      return json({ error: "The URL does not match the selected provider." }, 400);
    }

    canonicalUrl = url.toString();
    sourceKey = externalSourceKey(provider, url);
    externalVideoId = sourceKey.split(":").slice(1).join(":");

    const thumbnail = safeHttpsUrl(body.thumbnailUrl);

    const bookmark = await prisma.bookmark.upsert({
      where: {
        userId_sourceKey: { userId, sourceKey },
      },
      create: {
        userId,
        provider,
        sourceKey,
        externalVideoId,
        title,
        creator,
        description,
        thumbnailUrl: thumbnail?.toString() ?? null,
        canonicalUrl,
        collectionName,
      },
      update: {
        title,
        creator,
        description,
        thumbnailUrl: thumbnail?.toString() ?? null,
        canonicalUrl,
        collectionName,
      },
    });

    return json({ bookmark, saved: true }, 201);
  } catch (error) {
    console.error("[bookmarks] POST failed:", error);
    return json({ error: "Unable to save this bookmark." }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const userId = await signedInUser();
    if (!userId) return json({ error: "Please sign in." }, 401);

    const body = await request.json().catch(() => null);
    const id = cleanText(body?.id, 100);
    const collectionName = validCollection(body?.collectionName);

    if (!id) return json({ error: "Bookmark ID is required." }, 400);

    const existing = await prisma.bookmark.findFirst({
      where: { id, userId },
      select: { id: true },
    });

    if (!existing) return json({ error: "Bookmark not found." }, 404);

    const bookmark = await prisma.bookmark.update({
      where: { id },
      data: { collectionName },
    });

    return json({ bookmark });
  } catch (error) {
    console.error("[bookmarks] PATCH failed:", error);
    return json({ error: "Unable to update this bookmark." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const userId = await signedInUser();
    if (!userId) return json({ error: "Please sign in." }, 401);

    const id = cleanText(
      request.nextUrl.searchParams.get("id"),
      100,
    );

    if (!id) return json({ error: "Bookmark ID is required." }, 400);

    const result = await prisma.bookmark.deleteMany({
      where: { id, userId },
    });

    if (!result.count) return json({ error: "Bookmark not found." }, 404);

    return json({ deleted: true });
  } catch (error) {
    console.error("[bookmarks] DELETE failed:", error);
    return json({ error: "Unable to remove this bookmark." }, 500);
  }
}
