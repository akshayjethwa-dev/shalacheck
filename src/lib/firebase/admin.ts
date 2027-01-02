// src/lib/firebase/admin.ts
import "server-only";
import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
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

function initAdmin(): App {
  if (getApps().length) return getApps()[0]!;

  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true") {
    return initializeApp({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    });
  }

  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID!,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
      privateKey: normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY),
    }),
  });
}

export const adminApp = initAdmin();
export const adminAuth: Auth = getAuth(adminApp);
export const db = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);