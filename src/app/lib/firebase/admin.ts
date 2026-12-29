// src/lib/firebase/admin.ts
import "server-only";
import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

function normalizePrivateKey(raw: string | undefined): string {
  if (!raw) {
    throw new Error("FIREBASE_PRIVATE_KEY is not set");
  }

  return raw
    .replace(/^"|"$/g, "")        // strip surrounding double quotes
    .replace(/\\n/g, "\n")        // literal \n → real newline
    .replace(/\r\n/g, "\n")       // CRLF → LF (Windows .env files)
    .replace(/\r/g, "\n")         // stray CR → LF
    .trim();                      // remove trailing whitespace/newlines
}

function initAdmin(): App | null {
  if (getApps().length) return getApps()[0]!;

  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true") {
    return initializeApp({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-shalacheck",
    });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    console.warn(
      "[ShalaCheck] Firebase Admin credentials not configured — running without a live Firestore connection."
    );
    return null;
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: normalizePrivateKey(privateKey),
    }),
  });
}

export const adminApp = initAdmin();
export const db = adminApp ? getFirestore(adminApp) : null;
export const adminStorage = adminApp ? getStorage(adminApp) : null;