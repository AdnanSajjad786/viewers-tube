export const SOCIAL_PLATFORMS = [
  "facebook",
  "instagram",
  "tiktok",
  "youtube",
  "x",
  "pinterest",
  "linkedin",
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_PLATFORM_STATUS: Record<
  SocialPlatform,
  "awaiting_credentials"
> = {
  facebook: "awaiting_credentials",
  instagram: "awaiting_credentials",
  tiktok: "awaiting_credentials",
  youtube: "awaiting_credentials",
  x: "awaiting_credentials",
  pinterest: "awaiting_credentials",
  linkedin: "awaiting_credentials",
};

export function isSocialPlatform(value: string): value is SocialPlatform {
  return SOCIAL_PLATFORMS.includes(value as SocialPlatform);
}
