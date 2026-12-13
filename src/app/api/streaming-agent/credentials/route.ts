import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authenticateStreamingAgent } from "@/lib/streaming-agent-auth";
import {
  decryptLiveSecret,
  encryptLiveSecret,
} from "@/lib/live-integration-crypto";

function response(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      Pragma: "no-cache",
    },
  });
}

function validRtmpTarget(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ["rtmp:", "rtmps:"].includes(url.protocol) &&
      !!url.hostname &&
      !url.username &&
      !url.password &&
      url.hostname !== "localhost" &&
      !url.hostname.endsWith(".local")
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const agent = await authenticateStreamingAgent(request);

  if (!agent) {
    return response({ error: "Invalid or revoked agent credentials." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ error: "Invalid request." }, 400);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    return response({ error: "Invalid request body." }, 400);
  }

  const relayId =
    typeof (body as Record<string, unknown>).relayId === "string"
      ? ((body as Record<string, unknown>).relayId as string)
      : "";

  if (!relayId || relayId.length > 128) {
    return response({ error: "A valid relay ID is required." }, 400);
  }

  const now = new Date();

  const relay = await prisma.liveRelay.findFirst({
    where: {
      id: relayId,
      agentId: agent.id,
      enabled: true,
      leaseExpiresAt: { gt: now },
      liveStream: {
        is: {
          enabled: true,
          visibility: "PUBLIC",
          channel: {
            is: {
              owner: { is: { id: agent.userId } },
            },
          },
        },
      },
    },
    select: {
      id: true,
      destination: true,
      liveStream: {
        select: {
          streamPath: true,
          channel: {
            select: {
              owner: { select: { id: true } },
            },
          },
        },
      },
    },
  });

  if (!relay) {
    return response(
      { error: "Relay is not assigned to this agent or its lease has expired." },
      409,
    );
  }

  const userId = relay.liveStream.channel.owner.id;

  try {
    if (relay.destination === "ONESTREAM") {
      const connection = await prisma.oneStreamConnection.findUnique({
        where: { userId },
        select: {
          encryptedTargetUrl: true,
          enabled: true,
        },
      });

      if (!connection?.enabled) {
        return response({ error: "OneStream is not connected or enabled." }, 409);
      }

      const target = await decryptLiveSecret(connection.encryptedTargetUrl);

      if (!validRtmpTarget(target)) {
        return response({ error: "OneStream destination URL is invalid." }, 409);
      }

      return response({
        success: true,
        relayId: relay.id,
        destination: "ONESTREAM",
        sourcePath: relay.liveStream.streamPath,
        target,
        leaseExpiresAt: relay ? now.getTime() + 45_000 : null,
      });
    }

    const manualKey = await prisma.twitchManualStreamKey.findUnique({
      where: { userId },
      select: { encryptedStreamKey: true },
    });
    if (manualKey) {
      const streamKey = await decryptLiveSecret(manualKey.encryptedStreamKey);
      if (!/^[A-Za-z0-9:_-]{8,256}$/.test(streamKey)) {
        return response({ error: "Saved Twitch stream key is invalid. Save it again." }, 409);
      }
      return response({
        success: true,
        relayId: relay.id,
        destination: "TWITCH",
        sourcePath: relay.liveStream.streamPath,
        target: `rtmp://live.twitch.tv/app/${streamKey}`,
        leaseExpiresAt: now.getTime() + 45_000,
      });
    }

    const connection = await prisma.twitchConnection.findUnique({
      where: { userId },
    });

    if (!connection) {
      return response({ error: "Twitch is not connected." }, 409);
    }

    if (!connection.scopes.includes("channel:read:stream_key")) {
      return response({ error: "Twitch stream-key permission is missing." }, 409);
    }

    const clientId = process.env.TWITCH_CLIENT_ID;
    const clientSecret = process.env.TWITCH_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      return response({ error: "Twitch OAuth is not configured on the server." }, 503);
    }

    let accessToken = await decryptLiveSecret(connection.encryptedAccessToken);
    let refreshToken = await decryptLiveSecret(connection.encryptedRefreshToken);

    if (connection.accessTokenExpiresAt.getTime() <= Date.now() + 60_000) {
      const refreshResponse = await fetch(
        "https://id.twitch.tv/oauth2/token",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: "refresh_token",
            refresh_token: refreshToken,
          }),
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        return response({ error: "Twitch authorization refresh failed. Reconnect Twitch." }, 409);
      }

      const refreshed = await refreshResponse.json() as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string[];
      };

      if (
        !refreshed.access_token ||
        !refreshed.refresh_token ||
        !refreshed.expires_in
      ) {
        return response({ error: "Twitch returned an invalid refresh response." }, 502);
      }

      accessToken = refreshed.access_token;
      refreshToken = refreshed.refresh_token;

      await prisma.twitchConnection.update({
        where: { userId },
        data: {
          encryptedAccessToken: await encryptLiveSecret(accessToken),
          encryptedRefreshToken: await encryptLiveSecret(refreshToken),
          accessTokenExpiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
          ...(refreshed.scope ? { scopes: refreshed.scope } : {}),
        },
      });

      if (
        refreshed.scope &&
        !refreshed.scope.includes("channel:read:stream_key")
      ) {
        return response({ error: "Twitch stream-key permission is missing. Reconnect Twitch." }, 409);
      }
    }

    const keyResponse = await fetch(
      "https://api.twitch.tv/helix/streams/key?broadcaster_id=" +
        encodeURIComponent(connection.twitchUserId),
      {
        headers: {
          "Client-Id": clientId,
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      },
    );

    if (!keyResponse.ok) {
      return response({ error: "Twitch stream key could not be retrieved." }, 502);
    }

    const keyData = await keyResponse.json() as {
      data?: Array<{ stream_key?: string }>;
    };

    const streamKey = keyData.data?.[0]?.stream_key;

    if (!streamKey) {
      return response({ error: "Twitch did not return a stream key." }, 502);
    }

    return response({
      success: true,
      relayId: relay.id,
      destination: "TWITCH",
      sourcePath: relay.liveStream.streamPath,
      target: `rtmp://live.twitch.tv/app/${streamKey}`,
      leaseExpiresAt: now.getTime() + 45_000,
    });
  } catch {
    return response({ error: "Could not securely retrieve relay credentials." }, 500);
  }
}
