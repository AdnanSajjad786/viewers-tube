function getEncryptionKey(): Uint8Array<ArrayBuffer> {
  const value = process.env.STORAGE_CREDENTIALS_ENCRYPTION_KEY;

  if (!value) {
    throw new Error("STORAGE_ENCRYPTION_KEY_MISSING");
  }

  let decoded: string;

  try {
    decoded = atob(value);
  } catch {
    throw new Error("STORAGE_ENCRYPTION_KEY_INVALID");
  }

  const key = new Uint8Array(decoded.length);
  key.set(Uint8Array.from(decoded, (character) => character.charCodeAt(0)));

  if (key.length !== 32) {
    throw new Error("STORAGE_ENCRYPTION_KEY_INVALID");
  }

  return key;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) =>
    character.charCodeAt(0)
  );
}

async function importedKey(): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    getEncryptionKey(),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptLiveSecret(secret: string): Promise<string> {
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const key = await importedKey();

  const encryptedWithTag = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      key,
      new TextEncoder().encode(secret)
    )
  );

  const tag = encryptedWithTag.slice(-16);
  const ciphertext = encryptedWithTag.slice(0, -16);

  return [
    "v1",
    toBase64(iv),
    toBase64(tag),
    toBase64(ciphertext),
  ].join(".");
}

export async function decryptLiveSecret(value: string): Promise<string> {
  const [version, ivText, tagText, ciphertextText] = value.split(".");

  if (
    version !== "v1" ||
    !ivText ||
    !tagText ||
    ciphertextText === undefined
  ) {
    throw new Error("STORAGE_SECRET_FORMAT_INVALID");
  }

  const iv = fromBase64(ivText);
  const tag = fromBase64(tagText);
  const ciphertext = fromBase64(ciphertextText);

  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("STORAGE_SECRET_FORMAT_INVALID");
  }

  const encryptedWithTag = new Uint8Array(
    ciphertext.length + tag.length
  );
  encryptedWithTag.set(ciphertext);
  encryptedWithTag.set(tag, ciphertext.length);

  const plaintext = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv, tagLength: 128 },
    await importedKey(),
    encryptedWithTag
  );

  return new TextDecoder().decode(plaintext);
}
