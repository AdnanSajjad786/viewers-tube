import {
  encryptStorageSecret,
  decryptStorageSecret,
} from "@/lib/storage-crypto";

export function encryptSocialToken(token: string): string {
  if (!token.trim()) throw new Error("Social token cannot be empty.");
  return encryptStorageSecret(token);
}

export function decryptSocialToken(ciphertext: string): string {
  if (!ciphertext.trim()) throw new Error("Encrypted social token is missing.");
  return decryptStorageSecret(ciphertext);
}
