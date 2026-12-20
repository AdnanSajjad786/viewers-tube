import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSocialToken, decryptSocialToken } from "@/lib/social-connection-crypto";
import { isSocialPlatform } from "@/lib/social-platforms";
import {
  providerCredentials, socialOAuthBaseUrl, socialCallbackUrl, sha256,
} from "@/lib/social-oauth";

type Context = { params: Promise<{ provider: string }> };

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  refresh_expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
  data?: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_expires_in?: number;
    refresh_token_expires_in?: number;
    scope?: string;
  };
};

export async function GET(request: Request, context: Context) {
  try {
    const { provider: rawProvider } = await context.params;
    if (!isSocialPlatform(rawProvider)) return NextResponse.json({ error: "Unsupported provider." }, { status: 404 });
    const provider = rawProvider;
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ error: "Sign in to complete authorization." }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, signupType: true, creatorApplicationStatus: true },
    });
    if (!user || (user.role !== "ADMIN" &&
      !(user.signupType === "CREATOR" && user.creatorApplicationStatus === "APPROVED"))) {
      return NextResponse.json({ error: "Approved Creator or Admin access required." }, { status: 403 });
    }

    const url = new URL(request.url);
    const oauthError = url.searchParams.get("error");
    if (oauthError) return NextResponse.json({ error: "The provider declined authorization.", providerError: oauthError.slice(0, 100) }, { status: 400 });

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state || code.length > 4096 || state.length > 512) {
      return NextResponse.json({ error: "Invalid OAuth callback parameters." }, { status: 400 });
    }

    const stateHash = await sha256(state);
    const stateRecord = await prisma.socialOAuthState.findUnique({ where: { stateHash } });
    const now = new Date();
    if (!stateRecord || stateRecord.userId !== userId || stateRecord.provider !== provider ||
        stateRecord.consumedAt || stateRecord.expiresAt <= now) {
      return NextResponse.json({ error: "OAuth state is invalid, expired, or already used." }, { status: 400 });
    }

    const claimed = await prisma.socialOAuthState.updateMany({
      where: { id: stateRecord.id, userId, provider, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) {
      return NextResponse.json({ error: "OAuth state has already been used." }, { status: 409 });
    }

    const credentials = providerCredentials(provider);
    if (!credentials) return NextResponse.json({ error: "Provider credentials are not configured." }, { status: 503 });

    const redirectUri = socialCallbackUrl(socialOAuthBaseUrl(), provider);
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    });

    if (provider === "tiktok") {
      form.set("client_key", credentials.clientId);
      form.set("client_secret", credentials.clientSecret);
    } else {
      form.set("client_id", credentials.clientId);
      if (credentials.config.tokenAuth !== "basic") form.set("client_secret", credentials.clientSecret);
    }

    if (credentials.config.pkce) {
      if (!stateRecord.codeVerifierEncrypted) {
        return NextResponse.json({ error: "PKCE verifier is missing. Restart the connection process." }, { status: 400 });
      }
      form.set("code_verifier", decryptSocialToken(stateRecord.codeVerifierEncrypted));
    }

    const tokenHeaders: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    };
    if (credentials.config.tokenAuth === "basic") {
      const basicClientId = credentials.config.tokenAuthEncoding === "raw"
        ? credentials.clientId
        : new URLSearchParams({ value: credentials.clientId }).toString().slice("value=".length);
      const basicClientSecret = credentials.config.tokenAuthEncoding === "raw"
        ? credentials.clientSecret
        : new URLSearchParams({ value: credentials.clientSecret }).toString().slice("value=".length);
      tokenHeaders.Authorization = `Basic ${btoa(`${basicClientId}:${basicClientSecret}`)}`;
    }

    let tokenResponse: Response;
    if (credentials.config.tokenMethod === "GET") {
      const tokenUrl = new URL(credentials.config.tokenUrl);
      for (const [key, value] of form.entries()) tokenUrl.searchParams.set(key, value);
      tokenResponse = await fetch(tokenUrl, { headers: { Accept: "application/json" } });
    } else {
      tokenResponse = await fetch(credentials.config.tokenUrl, {
        method: "POST", headers: tokenHeaders, body: form,
      });
    }

    const payload = await tokenResponse.json() as TokenResponse;
    if (!tokenResponse.ok) {
      console.error("[SOCIAL_OAUTH_TOKEN_EXCHANGE]", provider, tokenResponse.status, payload.error || "provider_error");
      return NextResponse.json({ error: "The provider token exchange failed. Check app credentials, redirect URI and approved scopes." }, { status: 502 });
    }

    const data = payload.data || payload;
    const accessToken = data.access_token;
    if (!accessToken) return NextResponse.json({ error: "Provider did not return an access token." }, { status: 502 });

    const refreshToken = data.refresh_token;
    const refreshExpirySeconds =
      data.refresh_token_expires_in ?? data.refresh_expires_in;
    const scopes = typeof data.scope === "string"
      ? data.scope.split(/[ ,]+/).filter(Boolean)
      : credentials.config.scopes;

    // Each OAuth authorization creates its own connection. Never overwrite
    // another account merely because it uses the same provider.
    const connection = await prisma.creatorSocialConnection.create({
      data: {
        userId,
        provider,
        accessTokenEncrypted: encryptSocialToken(accessToken),
        refreshTokenEncrypted: refreshToken ? encryptSocialToken(refreshToken) : null,
        scopes,
        status: "connected",
        accessTokenExpiresAt: typeof data.expires_in === "number"
          ? new Date(Date.now() + data.expires_in * 1000) : null,
        refreshTokenExpiresAt: typeof refreshExpirySeconds === "number"
          ? new Date(Date.now() + refreshExpirySeconds * 1000) : null,
      },
      select: { id: true },
    });

    return NextResponse.json({
      success: true,
      provider,
      status: "connected",
      message: "OAuth token stored securely. Provider account identity lookup and publishing permissions still require provider-specific verification.",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.name : "UnknownError";
    const code =
      error && typeof error === "object" && "code" in error
        ? String(error.code).slice(0, 40)
        : "NO_CODE";
    console.error("[SOCIAL_OAUTH_CALLBACK_FAILURE]", detail, code);
    return NextResponse.json({ error: "Social authorization could not be completed." }, { status: 500 });
  }
}
