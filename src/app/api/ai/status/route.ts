import { NextResponse } from "next/server";

import { getServerAiStatus } from "@/lib/ai/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cho biết máy chủ đã có API key chưa (không bao giờ trả về key). */
export async function GET() {
  return NextResponse.json(getServerAiStatus());
}
