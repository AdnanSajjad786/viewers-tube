import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";
import { encryptLiveSecret } from "@/lib/live-integration-crypto";
import { verifyTwitchOAuthState } from "@/lib/twitch-oauth-state";

const COOKIE = "vt_twitch_oauth_state";

function finish(request: Request, result: string) {
  const response = NextResponse.redirect(
    new URL(`/studio?liveIntegration=${encodeURIComponent(result)}`, request.url),
  );
  response.cookies.set(COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/studio/live/integrations/twitch",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = (await headers()).get("cookie") || "";
  const storedState = cookie.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

  if (url.searchParams.has("error")) return finish(request, "twitch_denied");
  if (!code || !state || !storedState || state !== storedState) {
    return finish(request, "twitch_state_invalid");
  }

  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  if (!userId || !(await isEligibleStudioUserById(userId)) ||
      !(await verifyTwitchOAuthState(state, userId))) {
    return finish(request, "twitch_session_invalid");
  }

  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  const redirectUri = process.env.TWITCH_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    return finish(request, "twitch_not_configured");
  }

  try {
    const tokenResponse = await fetch("https://id.twitch.tv/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!tokenResponse.ok) return finish(request, "twitch_token_failed");

    const tokens = await tokenResponse.json() as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
      scope: string[];
    };

    if (!tokens.access_token || !tokens.refresh_token ||
        !tokens.scope?.includes("channel:read:stream_key")) {
      return finish(request, "twitch_permission_missing");
    }

    const profileResponse = await fetch("https://api.twitch.tv/helix/users", {
      headers: {
        "Client-Id": clientId,
        Authorization: `Bearer ${tokens.access_token}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!profileResponse.ok) return finish(request, "twitch_profile_failed");

    const profile = await profileResponse.json() as {
      data?: Array<{ id: string; login: string; display_name: string }>;
    };
    const twitchUser = profile.data?.[0];
    if (!twitchUser?.id || !twitchUser.login) {
      return finish(request, "twitch_profile_missing");
    }

    await prisma.twitchConnection.upsert({
      where: { userId },
      create: {
        userId,
        twitchUserId: twitchUser.id,
        twitchLogin: twitchUser.login,
        displayName: twitchUser.display_name || twitchUser.login,
        encryptedAccessToken: await encryptLiveSecret(tokens.access_token),
        encryptedRefreshToken: await encryptLiveSecret(tokens.refresh_token),
        accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
        scopes: tokens.scope,
      },
      update: {
        twitchUserId: twitchUser.id,
        twitchLogin: twitchUser.login,
        displayName: twitchUser.display_name || twitchUser.login,
        encryptedAccessToken: await encryptLiveSecret(tokens.access_token),
        encryptedRefreshToken: await encryptLiveSecret(tokens.refresh_token),
        accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
        scopes: tokens.scope,
      },
    });

    return finish(request, "twitch_connected");
  } catch {
    return finish(request, "twitch_connection_failed");
  }
}
