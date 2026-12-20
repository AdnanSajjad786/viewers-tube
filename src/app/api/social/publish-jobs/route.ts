import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROVIDERS = new Set([
  "facebook", "instagram", "tiktok", "youtube", "x", "pinterest", "linkedin",
]);

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        signupType: true,
        creatorApplicationStatus: true,
      },
    });

    if (!user || (
      user.role !== "ADMIN" &&
      !(user.signupType === "CREATOR" && user.creatorApplicationStatus === "APPROVED")
    )) {
      return NextResponse.json(
        { error: "Approved Creator or Admin access required." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";
    const provider = typeof body?.provider === "string" ? body.provider.trim().toLowerCase() : "";
    const connectionId = typeof body?.connectionId === "string" ? body.connectionId.trim() : "";
    const destinationId = typeof body?.destinationId === "string" ? body.destinationId.trim() : "";
    const destinationType = typeof body?.destinationType === "string" ? body.destinationType.trim() : "";
    const consentGiven = body?.consentGiven === true;
    const rawPublishOptions = body?.publishOptions && typeof body.publishOptions === "object"
      && !Array.isArray(body.publishOptions) ? body.publishOptions as Record<string, unknown> : {};
    let publishOptions: Prisma.InputJsonValue = rawPublishOptions as Prisma.InputJsonValue;

    const allowedDestinationTypes: Record<string, string[]> = {
      facebook: ["facebook_page"],
      instagram: ["instagram_professional"],
      tiktok: ["tiktok_creator"],
      youtube: ["youtube_channel"],
      x: ["x_account"],
      pinterest: ["pinterest_board"],
      linkedin: ["linkedin_member", "linkedin_organization"],
    };

    if (!videoId || videoId.length > 128 || !PROVIDERS.has(provider) ||
        !connectionId || connectionId.length > 128 ||
        !destinationId || destinationId.length > 256 ||
        !allowedDestinationTypes[provider]?.includes(destinationType)) {
      return NextResponse.json({
        error: "A valid video, provider, connected account and provider destination are required.",
      }, { status: 400 });
    }

    if (provider === "tiktok" && !consentGiven) {
      return NextResponse.json({
        error: "Explicit TikTok publishing consent is required before queuing this post.",
      }, { status: 400 });
    }

    if (provider === "youtube") {
      const rawPrivacy = rawPublishOptions.privacyStatus;
      const privacyStatus = rawPrivacy === undefined
        ? "private"
        : typeof rawPrivacy === "string" ? rawPrivacy.trim() : "";
      const rawCategory = rawPublishOptions.categoryId;
      const categoryId = rawCategory === undefined
        ? "22"
        : typeof rawCategory === "string" || typeof rawCategory === "number"
          ? String(rawCategory).trim()
          : "";

      if (!["private", "unlisted", "public"].includes(privacyStatus)) {
        return NextResponse.json({
          error: "YouTube privacy must be private, unlisted, or public.",
        }, { status: 400 });
      }

      if (!/^\\d{1,3}$/.test(categoryId)) {
        return NextResponse.json({
          error: "YouTube categoryId must be a valid numeric category ID.",
        }, { status: 400 });
      }

      publishOptions = { privacyStatus, categoryId };
    }

    const video = await prisma.video.findFirst({
      where: {
        id: videoId,
        channel: { userId },
        removedAt: null,
        status: "READY",
        visibility: "PUBLIC",
      },
      select: { id: true, title: true },
    });

    if (!video) {
      return NextResponse.json(
        { error: "Video not found, not publishable, or you do not own it." },
        { status: 404 }
      );
    }

    const connection = await prisma.creatorSocialConnection.findFirst({
      where: {
        id: connectionId,
        userId,
        provider,
        status: "connected",
      },
      select: { id: true },
    });

    if (!connection) {
      return NextResponse.json(
        { error: "A connected account owned by your user is required for this platform." },
        { status: 409 }
      );
    }

    const job = await prisma.socialPublishJob.create({
      data: {
        userId,
        videoId: video.id,
        provider,
        connectionId: connection.id,
        destinationId,
        destinationType,
        publishOptions,
        ...(provider === "tiktok" ? { consentedAt: new Date() } : {}),
        status: "queued",
        idempotencyKey: randomUUID(),
        attempts: 0,
      },
      select: {
        id: true,
        videoId: true,
        provider: true,
        status: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      job,
      message: "Destination-specific publishing job queued. The worker will validate the account and destination; queueing does not mean the provider has published the post.",
    }, { status: 201 });
  } catch {
    return NextResponse.json({
      error: "Publishing queue is unavailable. The Social Hub database migration may not yet be applied.",
    }, { status: 503 });
  }
}
