// src/lib/auth/verify-admin.ts
import "server-only";
import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";
import { adminApp } from "@/lib/firebase/admin";

export interface AdminSession {
  uid: string;
  role: "admin" | "editor";
}

export async function verifyAdminSession(): Promise<AdminSession> {
  const token = (await cookies()).get("admin_token")?.value;
  if (!token) throw new Error("Unauthenticated");

  const decoded = await getAuth(adminApp).verifyIdToken(token);
  if (decoded.role !== "admin" && decoded.role !== "editor") {
    throw new Error("Forbidden");
  }
  return { uid: decoded.uid, role: decoded.role as "admin" | "editor" };
}