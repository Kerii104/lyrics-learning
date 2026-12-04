import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { analyzeLines } from "@/lib/ai/analyze";
import { resolveAiConfig } from "@/lib/ai/config";
import { AiError } from "@/lib/ai/providers";
import { clientIp, jsonError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_TARGETS_PER_REQUEST = 8;
const MAX_LINES = 800;
const MAX_LINE_LENGTH = 800;

const BodySchema = z.object({
  song: z.object({
    title: z.string().max(300).optional().default(""),
    artist: z.string().max(300).optional().default(""),
  }),
  lines: z.array(z.string().max(MAX_LINE_LENGTH)).min(1).max(MAX_LINES),
  targets: z.array(z.number().int().min(0)).min(1).max(MAX_TARGETS_PER_REQUEST),
  language: z.enum(["vi", "en"]),
});

function aiErrorResponse(err: unknown) {
  if (err instanceof AiError) return jsonError(err.code, err.message, err.status, err.detail);
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return jsonError("AI_UPSTREAM", "Đã xảy ra lỗi khi phân tích.", 500, detail);
}

export async function POST(req: NextRequest) {
  const limit = rateLimit(`analyze:${clientIp(req)}`, 30, 60_000);
  if (!limit.allowed) {
    return jsonError("RATE_LIMITED", "Bạn đang gửi yêu cầu phân tích quá nhanh. Vui lòng đợi vài giây.", 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("VALIDATION", "Body không phải JSON hợp lệ.", 400);
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    return jsonError("VALIDATION", "Dữ liệu gửi lên không hợp lệ.", 400, detail);
  }

  const { song, lines, language } = parsed.data;
  const targets = [...new Set(parsed.data.targets)].filter((index) => index < lines.length);
  if (targets.length === 0) {
    return jsonError("VALIDATION", "Không có câu nào để phân tích.", 400);
  }

  let config;
  try {
    config = resolveAiConfig(req.headers);
  } catch (err) {
    return aiErrorResponse(err);
  }

  try {
    const result = await analyzeLines({ song, lines, targets, language }, config, req.signal);
    return NextResponse.json(result);
  } catch (err) {
    return aiErrorResponse(err);
  }
}
