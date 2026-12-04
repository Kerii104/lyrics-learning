import { NextResponse, type NextRequest } from "next/server";

import { resolveAiConfig } from "@/lib/ai/config";
import { AiError, callAi } from "@/lib/ai/providers";
import { parseModelJson } from "@/lib/ai/normalize";
import { clientIp, jsonError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const PING_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["ok"],
  properties: { ok: { type: "boolean", description: "Always true." } },
};

/** Gọi thử một yêu cầu tối thiểu để kiểm tra API key / mô hình có hoạt động không. */
export async function POST(req: NextRequest) {
  const limit = rateLimit(`ai-test:${clientIp(req)}`, 10, 60_000);
  if (!limit.allowed) {
    return jsonError("RATE_LIMITED", "Bạn đang kiểm tra quá nhanh. Vui lòng đợi vài giây.", 429);
  }

  let config;
  try {
    config = resolveAiConfig(req.headers);
  } catch (err) {
    if (err instanceof AiError) return jsonError(err.code, err.message, err.status, err.detail);
    return jsonError("AI_NOT_CONFIGURED", "Chưa cấu hình API key AI.", 503);
  }

  const started = Date.now();
  try {
    const response = await callAi(config, {
      system: "You are a connectivity check. Reply with JSON only.",
      user: 'Reply with {"ok": true}.',
      schema: PING_SCHEMA,
      schemaHint: 'JSON SCHEMA\nYour answer must be a JSON object with this exact shape:\n{"type":"object","additionalProperties":false,"required":["ok"],"properties":{"ok":{"type":"boolean"}}}',
      schemaName: "ping",
      maxOutputTokens: 256,
      timeoutMs: 25_000,
    });
    parseModelJson(response.text);
    return NextResponse.json({
      ok: true,
      provider: config.provider,
      model: response.model,
      latencyMs: Date.now() - started,
      degraded: Boolean(response.degraded),
    });
  } catch (err) {
    if (err instanceof AiError) return jsonError(err.code, err.message, err.status, err.detail);
    return jsonError("AI_UPSTREAM", "Không kiểm tra được kết nối AI.", 502);
  }
}
