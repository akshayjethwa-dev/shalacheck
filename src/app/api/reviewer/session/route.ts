import { NextResponse } from "next/server";
import { getReviewerSessionFromCookies } from "@/lib/reviewer/session";

export async function GET() {
  const session = await getReviewerSessionFromCookies();
  return NextResponse.json(session, {
    status: 200,
    headers: { "Cache-Control": "no-store, private" },
  });
}
