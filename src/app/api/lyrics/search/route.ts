import { NextResponse, type NextRequest } from "next/server";

import { LyricsError, searchLyrics } from "@/lib/lyrics";
import { clientIp, jsonError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 200;

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (query.length < MIN_QUERY_LENGTH) {
    return jsonError("VALIDATION", "Từ khóa tìm kiếm quá ngắn (cần ít nhất 2 ký tự).", 400);
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return jsonError("VALIDATION", "Từ khóa tìm kiếm quá dài.", 400);
  }

  const limit = rateLimit(`search:${clientIp(req)}`, 60, 60_000);
  if (!limit.allowed) {
    return jsonError("RATE_LIMITED", "Bạn đang tìm kiếm quá nhanh. Vui lòng đợi vài giây.", 429);
  }

  try {
    const results = await searchLyrics(query);
    return NextResponse.json({ results });
  } catch (err) {
    if (err instanceof LyricsError) return jsonError(err.code, err.message, err.status, err.detail);
    return jsonError("LYRICS_UPSTREAM", "Không thể tải kết quả tìm kiếm lời bài hát.", 502);
  }
}
