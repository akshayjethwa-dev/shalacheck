// src/lib/data/schools.ts
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/firebase/admin";
import type { School } from "@/types";

export async function getPublishedSchools(): Promise<School[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools");

  const snap = await db
    .collection("schools")
    .where("status", "==", "published")
    .orderBy("name")
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as School));
}

export async function getSchoolBySlug(slug: string): Promise<School | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools", `school:${slug}`);

  const snap = await db
    .collection("schools")
    .where("slug", "==", slug)
    .where("status", "==", "published")
    .limit(1)
    .get();

  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, ...doc.data() } as School;
}