// src/lib/storage/receipts.ts
import "server-only";
import { adminStorage } from "@/lib/firebase/admin";

export async function getReceiptSignedUrl(
  storagePath: string,
  expiresInMinutes = 15
): Promise<string> {
  const file = adminStorage.bucket().file(storagePath);
  const [url] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + expiresInMinutes * 60 * 1000,
  });
  return url;
}