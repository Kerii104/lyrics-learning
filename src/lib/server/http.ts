import { NextResponse, type NextRequest } from "next/server";

/** Trả về lỗi JSON có cấu trúc thống nhất: { error: { code, message, detail? } }. */
export function jsonError(code: string, message: string, status: number, detail?: string) {
  return NextResponse.json({ error: { code, message, ...(detail ? { detail } : {}) } }, { status });
}

export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
