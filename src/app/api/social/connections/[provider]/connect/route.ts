import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSocialToken } from "@/lib/social-connection-crypto";
import { isSocialPlatform } from "@/lib/social-platforms";
import {
  SOCIAL_OAUTH_CONFIG, providerCredentials, socialOAuthBaseUrl,
  socialCallbackUrl, randomUrlSafe, sha256,
} from "@/lib/social-oauth";

type Context = { params: Promise<{ provider: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { provider: rawProvider } = await context.params;
    if (!isSocialPlatform(rawProvider)) {
      return NextResponse.json({ error: "Unsupported social platform." }, { status: 404 });
    }
    const provider = rawProvider;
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

    const credentials = providerCredentials(provider);
    if (!credentials) {
      const config = SOCIAL_OAUTH_CONFIG[provider];
      return NextResponse.json({
        success: false,
        code: "SOCIAL_PROVIDER_SETUP_REQUIRED",
        provider,
        message: `${provider.charAt(0).toUpperCase()}${provider.slice(1)} authorization is not available yet because its developer app credentials have not been configured.`,
        setup: {
          requiredEnvironmentVariables: [config.clientIdEnv, config.clientSecretEnv],
          credentialsConfigured: false,
          instagramCanUseFacebookApp: provider === "instagram",
        },
        nextStep: "Create or configure the provider's official developer app, then add its credentials to the server environment.",
      }, { status: 503 });
    }

    const base = socialOAuthBaseUrl();
    const redirectUri = socialCallbackUrl(base, provider);
    const state = randomUrlSafe();
    const stateHash = await sha256(state);
    const verifier = credentials.config.pkce ? randomUrlSafe(48) : null;

    await prisma.socialOAuthState.create({
      data: {
        userId, provider, stateHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        ...(verifier ? { codeVerifierEncrypted: encryptSocialToken(verifier) } : {}),
      },
    });

    const url = new URL(credentials.config.authorizeUrl);
    url.searchParams.set(credentials.config.clientIdParam || "client_id", credentials.clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", credentials.config.scopes.join(" "));
    url.searchParams.set("state", state);

    if (provider === "youtube") {
      url.searchParams.set("access_type", "offline");
      url.searchParams.set("prompt", "consent");
      url.searchParams.set("include_granted_scopes", "true");
    }
    if (provider === "x" && verifier) {
      url.searchParams.set("code_challenge", await sha256(verifier));
      url.searchParams.set("code_challenge_method", "S256");
    }
    if (provider === "facebook" || provider === "instagram") {
      url.searchParams.set("auth_type", "rerequest");
    }

    return NextResponse.redirect(url);
  } catch {
    return NextResponse.json({ error: "Unable to start social authorization. Check the OAuth base URL and server configuration." }, { status: 500 });
  }
}
