import { NextResponse, type NextRequest } from "next/server";

import { getLyrics, LyricsError, parseSongId } from "@/lib/lyrics";
import { clientIp, jsonError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!parseSongId(id)) {
    return jsonError("VALIDATION", "ID bài hát không hợp lệ.", 400);
  }

  // Tên bài người dùng vừa bấm, chỉ để hiển thị cho khớp với kết quả tìm kiếm.
  const title = req.nextUrl.searchParams.get("title")?.trim() ?? "";

  const limit = rateLimit(`lyrics:${clientIp(req)}`, 60, 60_000);
  if (!limit.allowed) {
    return jsonError("RATE_LIMITED", "Bạn đang tải lời bài hát quá nhanh. Vui lòng đợi vài giây.", 429);
  }

  try {
    const song = await getLyrics(id, { title: title.length > 0 && title.length <= 200 ? title : undefined });
    return NextResponse.json({ song });
  } catch (err) {
    if (err instanceof LyricsError) return jsonError(err.code, err.message, err.status, err.detail);
    return jsonError("LYRICS_UPSTREAM", "Không thể tải lời bài hát.", 502);
  }
}
