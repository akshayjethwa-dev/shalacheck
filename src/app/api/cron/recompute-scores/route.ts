import crypto from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { recomputeAllOfficialScores } from "@/lib/data/school-scores";

function extractProvidedSecret(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const headerToken = request.headers.get("x-cron-secret")?.trim();
  return headerToken || null;
}

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleRecompute(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured on this server." },
      { status: 503 }
    );
  }

  const provided = extractProvidedSecret(request);
  if (!provided || !secretsMatch(provided, expectedSecret)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized." },
      { status: 401 }
    );
  }

  try {
    const summary = await recomputeAllOfficialScores({
      trigger: "nightly_cron",
      actorUid: "system:nightly_cron",
    });

    revalidateTag("schools", "max");

    return NextResponse.json({
      ok: true,
      ...summary,
    });
  } catch (err) {
    console.error("[ShalaCheck] Nightly score recomputation failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to recompute official scores." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleRecompute(request);
}

export async function GET(request: NextRequest) {
  return handleRecompute(request);
}
