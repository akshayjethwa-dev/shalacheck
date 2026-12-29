// scripts/set-admin-role.mjs
import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.join(process.cwd(), ".env.local") });

import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function normalizePrivateKey(raw) {
  if (!raw) throw new Error("FIREBASE_PRIVATE_KEY is not set");
  return raw
    .replace(/^"|"$/g, "")
    .replace(/^'|'$/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();
}

const identifier = process.argv[2];
if (!identifier) {
  console.error("Usage: node scripts/set-admin-role.mjs <UID_OR_EMAIL>");
  process.exit(1);
}

const app = initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY),
  }),
});

const auth = getAuth(app);

async function resolveUid(idOrEmail) {
  // If it looks like an email, look up the user to get the real UID.
  if (idOrEmail.includes("@")) {
    const user = await auth.getUserByEmail(idOrEmail);
    return user.uid;
  }
  return idOrEmail;
}

(async () => {
  try {
    const uid = await resolveUid(identifier);
    await auth.setCustomUserClaims(uid, { role: "admin" });
    console.log(`✅ role: "admin" assigned to UID: ${uid}`);
    process.exit(0);
  } catch (err) {
    console.error("❌ assignment failed:", err.message);
    process.exit(1);
  }
})();