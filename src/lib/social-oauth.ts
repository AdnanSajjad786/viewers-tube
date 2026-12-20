import type { SocialPlatform } from "@/lib/social-platforms";

type ProviderConfig = {
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  clientIdEnv: string;
  clientSecretEnv: string;
  clientIdParam?: string;
  tokenMethod?: "POST" | "GET";
  tokenAuth?: "body" | "basic";
  tokenAuthEncoding?: "form" | "raw";
  pkce?: boolean;
};

export const SOCIAL_OAUTH_CONFIG: Record<SocialPlatform, ProviderConfig> = {
  facebook: {
    authorizeUrl: "https://www.facebook.com/v24.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v24.0/oauth/access_token",
    scopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts"],
    clientIdEnv: "SOCIAL_FACEBOOK_CLIENT_ID",
    clientSecretEnv: "SOCIAL_FACEBOOK_CLIENT_SECRET",
    tokenMethod: "GET",
  },
  instagram: {
    authorizeUrl: "https://www.facebook.com/v24.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v24.0/oauth/access_token",
    scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list"],
    clientIdEnv: "SOCIAL_INSTAGRAM_CLIENT_ID",
    clientSecretEnv: "SOCIAL_INSTAGRAM_CLIENT_SECRET",
    tokenMethod: "GET",
  },
  tiktok: {
    authorizeUrl: "https://www.tiktok.com/v2/auth/authorize/",
    tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
    scopes: ["user.info.basic", "video.publish"],
    clientIdEnv: "SOCIAL_TIKTOK_CLIENT_KEY",
    clientSecretEnv: "SOCIAL_TIKTOK_CLIENT_SECRET",
    clientIdParam: "client_key",
  },
  youtube: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
    ],
    clientIdEnv: "SOCIAL_YOUTUBE_CLIENT_ID",
    clientSecretEnv: "SOCIAL_YOUTUBE_CLIENT_SECRET",
  },
  x: {
    authorizeUrl: "https://twitter.com/i/oauth2/authorize",
    tokenUrl: "https://api.twitter.com/2/oauth2/token",
    scopes: ["tweet.read", "users.read", "tweet.write", "offline.access"],
    clientIdEnv: "SOCIAL_X_CLIENT_ID",
    clientSecretEnv: "SOCIAL_X_CLIENT_SECRET",
    tokenAuth: "basic",
    pkce: true,
  },
  pinterest: {
    authorizeUrl: "https://www.pinterest.com/oauth/",
    tokenUrl: "https://api.pinterest.com/v5/oauth/token",
    scopes: ["boards:read", "pins:read", "pins:write"],
    clientIdEnv: "SOCIAL_PINTEREST_CLIENT_ID",
    clientSecretEnv: "SOCIAL_PINTEREST_CLIENT_SECRET",
    tokenAuth: "basic",
    tokenAuthEncoding: "raw",
  },
  linkedin: {
    authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    scopes: ["openid", "profile", "w_member_social"],
    clientIdEnv: "SOCIAL_LINKEDIN_CLIENT_ID",
    clientSecretEnv: "SOCIAL_LINKEDIN_CLIENT_SECRET",
  },
};

export function socialOAuthBaseUrl(): string {
  const raw = process.env.SOCIAL_OAUTH_BASE_URL || process.env.BETTER_AUTH_URL || "http://localhost:3001";
  const url = new URL(raw);
  const allowed = new Set([
    "http://localhost:3001",
    "http://localhost:8787",
    "http://192.168.100.72:3001",
    "https://web.adnansajjadnew786.workers.dev",
  ]);
  if (!allowed.has(url.origin)) throw new Error("SOCIAL_OAUTH_BASE_URL must be one of the approved Viewers Tube origins.");
  return url.origin;
}

export function socialCallbackUrl(base: string, provider: string): string {
  return `${base}/api/social/connections/${provider}/callback`;
}

export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64Url(new Uint8Array(digest));
}

export function randomUrlSafe(bytes = 32): string {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return base64Url(value);
}

export function providerCredentials(provider: keyof typeof SOCIAL_OAUTH_CONFIG) {
  const config = SOCIAL_OAUTH_CONFIG[provider];
  // Instagram Facebook Login can share the same Meta app credentials.
  const clientId = process.env[config.clientIdEnv] ||
    (provider === "instagram" ? process.env.SOCIAL_FACEBOOK_CLIENT_ID : undefined);
  const clientSecret = process.env[config.clientSecretEnv] ||
    (provider === "instagram" ? process.env.SOCIAL_FACEBOOK_CLIENT_SECRET : undefined);
  if (!clientId || !clientSecret) return null;
  return { config, clientId, clientSecret };
}
