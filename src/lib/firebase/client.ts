"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";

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
