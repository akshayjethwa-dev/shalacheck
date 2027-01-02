// src/lib/firebase/client.ts
"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";

const firebaseClientConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

let emulatorConnected = false;

export function isFirebaseClientConfigured(): boolean {
  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true") {
    return Boolean(firebaseClientConfig.projectId);
  }
  return Boolean(
    firebaseClientConfig.apiKey &&
      firebaseClientConfig.authDomain &&
      firebaseClientConfig.projectId
  );
}

function getClientApp(): FirebaseApp | null {
  if (!isFirebaseClientConfigured()) {
    return null;
  }

  if (getApps().length > 0) {
    return getApp();
  }

  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true") {
    return initializeApp({
      apiKey: firebaseClientConfig.apiKey || "demo-api-key",
      authDomain:
        firebaseClientConfig.authDomain ||
        `${firebaseClientConfig.projectId}.firebaseapp.com`,
      projectId: firebaseClientConfig.projectId,
    });
  }

  return initializeApp(firebaseClientConfig);
}

export function getClientAuth(): Auth | null {
  const app = getClientApp();
  if (!app) return null;

  const auth = getAuth(app);
  if (
    typeof window !== "undefined" &&
    process.env.NEXT_PUBLIC_USE_EMULATORS === "true" &&
    !emulatorConnected
  ) {
    const host =
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ||
      "http://127.0.0.1:9099";
    connectAuthEmulator(auth, host, { disableWarnings: true });
    emulatorConnected = true;
  }

  return auth;
}

// ---------------------------------------------------------------------------
// Phone OTP helpers
// ---------------------------------------------------------------------------

/**
 * One verifier per recaptcha container ID. Reusing a RecaptchaVerifier after
 * a failed attempt throws "auth/argument-error". Clearing before creating a
 * new one on the same container is the documented reset pattern.
 */
const verifiers = new Map<string, RecaptchaVerifier>();

/**
 * Step 1 of the phone OTP flow.
 *
 * @param phoneNumber E.164 format, e.g. "+919876543210"
 * @param recaptchaContainerId ID of a DOM element that already exists on the
 *   page (e.g. "recaptcha-container"). The element must be rendered before
 *   this function is called — a hidden div is fine.
 * @returns ConfirmationResult. Hold onto it — you need it for verifyPhoneOtp.
 */
export async function sendPhoneOtp(
  phoneNumber: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  const auth = getClientAuth();
  if (!auth) {
    throw new Error("Firebase Auth is not configured.");
  }

  // Reset any previous verifier bound to this container.
  const existing = verifiers.get(recaptchaContainerId);
  if (existing) {
    try {
      existing.clear();
    } catch {
      // Verifier already destroyed; ignore and create a fresh one.
    }
    verifiers.delete(recaptchaContainerId);
  }

  const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
    size: "invisible",
    callback: () => {
      // reCAPTCHA challenge resolved — signInWithPhoneNumber proceeds.
    },
  });
  verifiers.set(recaptchaContainerId, verifier);

  return signInWithPhoneNumber(auth, phoneNumber, verifier);
}

/**
 * Step 2 of the phone OTP flow.
 *
 * @param confirmation The object returned by sendPhoneOtp.
 * @param code The 6-digit code the user received.
 * @returns A fresh Firebase ID token. Send this as `Authorization: Bearer <token>`
 *   to your API route, which verifies it with adminAuth.verifyIdToken().
 */
export async function verifyPhoneOtp(
  confirmation: ConfirmationResult,
  code: string
): Promise<string> {
  const credential = await confirmation.confirm(code);
  return credential.user.getIdToken();
}