import { NextResponse } from "next/server";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import { createTwitchOAuthState } from "@/lib/twitch-oauth-state";

const COOKIE = "vt_twitch_oauth_state";

export async function GET() {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  const clientId = process.env.TWITCH_CLIENT_ID;
  const redirectUri = process.env.TWITCH_REDIRECT_URI;
  if (!clientId || !process.env.TWITCH_CLIENT_SECRET || !redirectUri) {
    return NextResponse.json({ error: "Twitch OAuth is not configured on this environment." }, { status: 503 });
  }

  try {
    const state = await createTwitchOAuthState(user.id);
    const url = new URL("https://id.twitch.tv/oauth2/authorize");
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "channel:read:stream_key",
      state,
    }).toString();

    const response = NextResponse.redirect(url);
    response.cookies.set(COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/studio/live/integrations/twitch",
      maxAge: 600,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Could not start Twitch authorization." }, { status: 500 });
  }
}
