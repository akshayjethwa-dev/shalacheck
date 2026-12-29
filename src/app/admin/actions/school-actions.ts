// src/app/admin/actions/school-actions.ts
"use server";

import { updateTag } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { schoolSchema } from "@/lib/schemas/school";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { FieldValue } from "firebase-admin/firestore";

export async function publishSchool(schoolId: string, rawInput: unknown) {
  const actor = await verifyAdminSession(); // throws if not admin/editor
  const parsed = schoolSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.flatten().fieldErrors };
  }

  const schoolRef = db.collection("schools").doc(schoolId);
  const before = (await schoolRef.get()).data();

  await schoolRef.update({
    ...parsed.data,
    status: "published",
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  });

  // Audit log
  await db.collection("auditLog").add({
    actorUid: actor.uid,
    action: "publish_school",
    entityType: "school",
    entityId: schoolId,
    before: before ?? null,
    after: parsed.data,
    timestamp: FieldValue.serverTimestamp(),
  });

  // On-demand revalidation — invalidates both the collection tag and
  // the per-school tag. updateTag is the Next 16 Server Action primitive:
  // immediate invalidation, read-your-own-writes, no profile argument.
  updateTag("schools");
  updateTag(`school:${parsed.data.slug}`);

  return { ok: true };
}