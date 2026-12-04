import type { AnalyzeRequest, AnalyzeResponse, LineAnalysis } from "@/lib/types";

import { buildLineCacheKey, cacheGet, cacheSet, hashLyrics } from "./cache";
import { parseModelJson, sanitizeLineAnalysis } from "./normalize";
import { buildSystemPrompt, buildUserMessage, SCHEMA_HINT } from "./prompt";
import { AiError, callAi, fallbackModels, type AiConfig } from "./providers";
import { ANALYSIS_JSON_SCHEMA } from "./schema";

/**
 * Ước lượng token đầu ra để không cắt cụt JSON khi phân tích nhiều câu.
 * Với Gemini, phần "suy nghĩ" (thinking) cũng tính vào giới hạn này, nên cần dư dả.
 * Chỉ là trần an toàn: token thực tế được tính theo lượng mô hình sinh ra.
 */
const OUTPUT_TOKENS_PER_LINE = 3000;
const OUTPUT_TOKENS_BASE = 4000;
const MAX_OUTPUT_TOKENS = 32_000;

/** Ngân sách thời gian cho cả một lần phân tích (route `/api/analyze` giới hạn 60 giây). */
const CALL_BUDGET_MS = 55_000;
/** Chỉ chuyển sang model dự phòng nếu còn đủ thời gian để nó kịp trả lời. */
const MIN_FALLBACK_MS = 6_000;

/** Lỗi tạm thời của model chính: nên thử model dự phòng thay vì báo lỗi ngay. */
const FALLBACK_CODES = new Set([
  "AI_OVERLOADED",
  "AI_UPSTREAM",
  "AI_RATE_LIMIT",
  "AI_MODEL_NOT_FOUND",
  "AI_TIMEOUT",
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractItems(parsed: unknown): unknown[] {
  const root = asRecord(parsed);
  const lines = root?.lines;
  return Array.isArray(lines) ? lines : [];
}

/**
 * Tìm đúng object phân tích cho một dòng: ưu tiên theo `index` (số thứ tự hiển thị),
 * sau đó theo `original`, cuối cùng theo vị trí trong mảng (nếu mô hình đánh số sai).
 */
function pickItem(items: unknown[], index: number, position: number, line: string): unknown {
  const byIndex = items.find((item) => {
    const value = asRecord(item)?.index;
    return typeof value === "number" && value === index + 1;
  });
  if (byIndex !== undefined) return byIndex;

  const byText = items.find((item) => asRecord(item)?.original === line);
  if (byText !== undefined) return byText;

  const candidate = asRecord(items[position]);
  if (candidate && (candidate.original === undefined || candidate.original === line)) return candidate;
  return undefined;
}

function describeError(err: unknown): { code: string; message: string } {
  if (err instanceof AiError) return { code: err.code, message: err.message };
  if (err instanceof Error) return { code: "AI_UPSTREAM", message: err.message };
  return { code: "AI_UPSTREAM", message: "Lỗi không xác định khi phân tích." };
}

/** Model phục vụ nhiều dòng nhất (khi toàn bộ kết quả lấy từ bộ nhớ đệm). */
function dominantModel(servedBy: Map<number, string>, models: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const model of servedBy.values()) counts.set(model, (counts.get(model) ?? 0) + 1);
  let best: string | undefined;
  for (const model of models) {
    const count = counts.get(model) ?? 0;
    if (count > 0 && (best === undefined || count > (counts.get(best) ?? 0))) best = model;
  }
  return best;
}

/**
 * Phân tích các dòng `targets`. Những dòng đã có trong bộ nhớ đệm được trả về ngay;
 * chỉ các dòng còn thiếu mới gọi AI (một lần cho cả lô để mô hình nắm ngữ cảnh).
 *
 * Nếu model chính gặp sự cố tạm thời (quá tải, hết lượt, không còn khả dụng), ứng dụng
 * lần lượt thử các model dự phòng của cùng nhà cung cấp; kết quả được đệm theo đúng model
 * đã sinh ra nó. Khi tra cứu, bản đệm của bất kỳ model nào trong chuỗi cũng được dùng lại,
 * nên một dòng đã được một model dự phòng phân tích sẽ không bị gọi lại chỉ vì model chính
 * được thử trước.
 */
export async function analyzeLines(
  input: AnalyzeRequest,
  cfg: AiConfig,
  signal?: AbortSignal,
): Promise<AnalyzeResponse> {
  const started = Date.now();
  const {
    song: { title, artist },
    lines,
    targets,
    language,
  } = input;
  const lyricsHash = hashLyrics(lines);

  const keyFor = (index: number, model: string): string =>
    buildLineCacheKey({ language, provider: cfg.provider, model, title, artist, lyricsHash, line: lines[index] });

  const models = [cfg.model, ...fallbackModels(cfg)];
  const results: Record<string, LineAnalysis> = {};
  /** Dòng nào đã có kết quả, và model nào đã sinh ra nó. */
  const servedBy = new Map<number, string>();
  let pending: number[] = [];

  for (const index of targets) {
    // Bản đệm của bất kỳ model nào trong chuỗi cũng dùng được: nếu model chính đang quá tải
    // và một model dự phòng đã phân tích dòng này rồi thì trả về ngay, không gọi lại AI lần nào.
    for (const model of models) {
      const cached = await cacheGet(keyFor(index, model));
      if (!cached) continue;
      results[String(index)] = cached;
      servedBy.set(index, model);
      break;
    }
    if (!servedBy.has(index)) pending.push(index);
  }

  let usage: AnalyzeResponse["meta"]["usage"];
  let error: AnalyzeResponse["error"];
  let generated = 0;
  let generatedModel: string | undefined;
  let lastError: unknown;

  for (let m = 0; m < models.length && pending.length > 0; m++) {
    const model = models[m];
    const isLast = m === models.length - 1;

    if (m > 0) {
      // Bản đệm của mọi model đã được tra ở trên; ở đây chỉ còn kiểm tra thời gian còn lại.
      if (started + CALL_BUDGET_MS - Date.now() < MIN_FALLBACK_MS) break;
    }

    const remaining = started + CALL_BUDGET_MS - Date.now();
    try {
      const response = await callAi(
        { ...cfg, model },
        {
          system: buildSystemPrompt(language),
          user: buildUserMessage({ title, artist, lines, targets: pending, language }),
          schema: ANALYSIS_JSON_SCHEMA,
          schemaHint: SCHEMA_HINT,
          schemaName: "lyric_analysis",
          maxOutputTokens: Math.min(
            MAX_OUTPUT_TOKENS,
            OUTPUT_TOKENS_BASE + OUTPUT_TOKENS_PER_LINE * pending.length,
          ),
          timeoutMs: Math.max(MIN_FALLBACK_MS, Math.min(CALL_BUDGET_MS, remaining)),
          // Còn model dự phòng thì chuyển ngay, không thử lại model đang hỏng.
          allowRetry: isLast,
        },
        signal,
      );
      usage = response.usage;

      let parsed: unknown;
      try {
        parsed = parseModelJson(response.text);
      } catch (err) {
        if (response.incomplete) {
          throw new AiError(
            "AI_RESPONSE",
            "Mô hình AI trả về kết quả chưa đầy đủ (chạm giới hạn độ dài). Hãy thử lại với ít câu hơn.",
          );
        }
        throw err;
      }
      const items = extractItems(parsed);
      const missing: number[] = [];
      pending.forEach((index, position) => {
        const raw = pickItem(items, index, position, lines[index]);
        const sanitized = raw === undefined ? null : sanitizeLineAnalysis(raw, lines[index]);
        if (!sanitized) {
          missing.push(index);
          return;
        }
        results[String(index)] = sanitized;
        servedBy.set(index, model);
        generated += 1;
        void cacheSet(keyFor(index, model), sanitized);
      });

      generatedModel = model;
      pending = missing;
      if (missing.length > 0) {
        if (Object.keys(results).length === 0) {
          throw new AiError(
            "AI_RESPONSE",
            "Mô hình AI không trả về phân tích hợp lệ cho các câu đã chọn. Hãy thử lại.",
          );
        }
        error = {
          code: "AI_INCOMPLETE",
          message: `Mô hình không phân tích được ${missing.length} câu. Hãy thử lại với các câu đó.`,
        };
        break;
      }
    } catch (err) {
      lastError = err;
      if (!isLast && err instanceof AiError && FALLBACK_CODES.has(err.code) && !signal?.aborted) continue;
      // Đã có kết quả từ bộ nhớ đệm thì vẫn trả về kèm thông báo lỗi một phần.
      if (Object.keys(results).length === 0) throw err;
      error = describeError(err);
      break;
    }
  }

  if (pending.length > 0 && !error) {
    // Hết model dự phòng (hoặc hết thời gian) mà vẫn còn câu chưa phân tích.
    const reason =
      lastError ?? new AiError("AI_TIMEOUT", "Không đủ thời gian để phân tích bằng model dự phòng.");
    if (Object.keys(results).length === 0) throw reason;
    error = describeError(reason);
  }

  const usedModel = generatedModel ?? dominantModel(servedBy, models) ?? cfg.model;
  return {
    results,
    meta: {
      provider: cfg.provider,
      model: usedModel,
      ...(usedModel !== cfg.model ? { fallbackFrom: cfg.model } : {}),
      cached: servedBy.size - generated,
      generated,
      durationMs: Date.now() - started,
      usage,
    },
    ...(error ? { error } : {}),
  };
}
