const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmacKey() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("OAUTH_STATE_SECRET_UNAVAILABLE");

  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createTwitchOAuthState(userId: string): Promise<string> {
  const payload = toBase64Url(encoder.encode(JSON.stringify({
    userId,
    nonce: toBase64Url(crypto.getRandomValues(new Uint8Array(24))),
    expiresAt: Date.now() + 10 * 60 * 1000,
  })));

  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(),
    encoder.encode(payload),
  );

  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifyTwitchOAuthState(
  value: string,
  expectedUserId: string,
): Promise<boolean> {
  try {
    const [payload, signature, extra] = value.split(".");
    if (!payload || !signature || extra) return false;

    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(),
      new Uint8Array(fromBase64Url(signature)),
      encoder.encode(payload),
    );
    if (!valid) return false;

    const data = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payload)),
    ) as { userId?: string; expiresAt?: number; nonce?: string };

    return data.userId === expectedUserId &&
      typeof data.expiresAt === "number" &&
      data.expiresAt > Date.now() &&
      typeof data.nonce === "string";
  } catch {
    return false;
  }
}
