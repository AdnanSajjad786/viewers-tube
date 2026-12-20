import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptSocialToken, encryptSocialToken } from "@/lib/social-connection-crypto";
import { isSocialPlatform } from "@/lib/social-platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Destination = {
  id: string;
  name: string;
  type: string;
};

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object")
    : [];
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

async function providerJson(url: string, token: string, versionHeaders = {}) {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...versionHeaders,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Provider returned HTTP ${response.status}. Check account permissions and granted scopes.`);
  }
  return body as Record<string, unknown>;
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, signupType: true, creatorApplicationStatus: true },
    });
    if (!user || (user.role !== "ADMIN" &&
      !(user.signupType === "CREATOR" && user.creatorApplicationStatus === "APPROVED"))) {
      return NextResponse.json({ error: "Approved Creator or Admin access required." }, { status: 403 });
    }

    const connectionId = new URL(request.url).searchParams.get("connectionId")?.trim();
    if (!connectionId || connectionId.length > 128) {
      return NextResponse.json({ error: "A valid connectionId is required." }, { status: 400 });
    }

    const connection = await prisma.creatorSocialConnection.findFirst({
      where: { id: connectionId, userId, status: "connected" },
      select: { id: true, provider: true, accessTokenEncrypted: true },
    });
    if (!connection || !isSocialPlatform(connection.provider) || !connection.accessTokenEncrypted) {
      return NextResponse.json({ error: "Connected account or encrypted access token not found." }, { status: 404 });
    }

    const token = decryptSocialToken(connection.accessTokenEncrypted);
    let destinations: Destination[] = [];

    switch (connection.provider) {
      case "facebook": {
        const result = await providerJson(
          "https://graph.facebook.com/v24.0/me/accounts?fields=id,name,tasks,access_token&limit=100",
          token
        );
        const pageTokens: Record<string, unknown> = {};
        destinations = records(result.data).flatMap((item) => {
          const id = stringValue(item.id);
          const pageToken = stringValue(item.access_token);
          if (!id || !pageToken) return [];
          pageTokens[id] = { accessToken: pageToken, pageId: id };
          return [{
            id,
            name: stringValue(item.name) || "Facebook Page",
            type: "facebook_page",
          }];
        });
        await prisma.creatorSocialConnection.update({
          where: { id: connection.id },
          data: {
            destinationMetadataEncrypted: encryptSocialToken(JSON.stringify(pageTokens)),
          },
        });
        break;
      }
      case "instagram": {
        const result = await providerJson(
          "https://graph.facebook.com/v24.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username},tasks&limit=100",
          token
        );
        const pageTokens: Record<string, unknown> = {};
        destinations = records(result.data).flatMap((page) => {
          const account = page.instagram_business_account as Record<string, unknown> | undefined;
          const id = stringValue(account?.id);
          const pageId = stringValue(page.id);
          const pageToken = stringValue(page.access_token);
          if (!id || !pageId || !pageToken) return [];
          pageTokens[id] = { accessToken: pageToken, pageId };
          return [{
            id,
            name: stringValue(account?.username) || stringValue(page.name) || "Instagram professional account",
            type: "instagram_professional",
          }];
        });
        await prisma.creatorSocialConnection.update({
          where: { id: connection.id },
          data: {
            destinationMetadataEncrypted: encryptSocialToken(JSON.stringify(pageTokens)),
          },
        });
        break;
      }
      case "tiktok": {
        const result = await providerJson(
          "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url",
          token
        );
        const data = result.data as Record<string, unknown> | undefined;
        const userInfo = data?.user as Record<string, unknown> | undefined;
        const id = stringValue(userInfo?.open_id);
        if (id) destinations = [{
          id,
          name: stringValue(userInfo?.display_name) || "TikTok account",
          type: "tiktok_creator",
        }];
        break;
      }
      case "youtube": {
        const result = await providerJson(
          "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
          token
        );
        destinations = records(result.items).map((item) => {
          const snippet = item.snippet as Record<string, unknown> | undefined;
          return {
            id: stringValue(item.id),
            name: stringValue(snippet?.title) || "YouTube channel",
            type: "youtube_channel",
          };
        }).filter((item) => item.id);
        break;
      }
      case "x": {
        const result = await providerJson(
          "https://api.x.com/2/users/me?user.fields=name,username",
          token
        );
        const data = result.data as Record<string, unknown> | undefined;
        const id = stringValue(data?.id);
        if (id) destinations = [{
          id,
          name: stringValue(data?.name) || stringValue(data?.username) || "X account",
          type: "x_account",
        }];
        break;
      }
      case "pinterest": {
        const [account, boards] = await Promise.all([
          providerJson("https://api.pinterest.com/v5/user_account", token),
          providerJson("https://api.pinterest.com/v5/boards?page_size=100", token),
        ]);
        destinations = records(boards.items).map((item) => ({
          id: stringValue(item.id),
          name: stringValue(item.name) || "Pinterest board",
          type: "pinterest_board",
        })).filter((item) => item.id);
        if (!destinations.length && stringValue(account.username)) {
          destinations = [{
            id: stringValue(account.username),
            name: stringValue(account.username),
            type: "pinterest_account",
          }];
        }
        break;
      }
      case "linkedin": {
        const result = await providerJson(
          "https://api.linkedin.com/v2/userinfo",
          token,
          { "X-Restli-Protocol-Version": "2.0.0" }
        );
        const id = stringValue(result.sub);
        if (id) destinations = [{
          id: `urn:li:person:${id}`,
          name: stringValue(result.name) || "LinkedIn member",
          type: "linkedin_member",
        }];
        break;
      }
    }

    return NextResponse.json({
      success: true,
      provider: connection.provider,
      connectionId: connection.id,
      destinations,
      count: destinations.length,
      message: destinations.length
        ? "Destinations retrieved. Select a destination before creating a publishing job."
        : "No eligible destinations were returned. Verify account type, app review and granted permissions.",
    });
  } catch (error) {
    console.error("[SOCIAL_DESTINATION_DISCOVERY]", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Destination discovery failed.",
    }, { status: 502 });
  }
}
