import type { ProviderId } from "@/lib/types";

/**
 * Lớp gọi AI thống nhất cho nhiều nhà cung cấp (Gemini / OpenAI / Anthropic /
 * endpoint tương thích OpenAI). Dùng `fetch` trực tiếp để không phụ thuộc SDK,
 * giữ bundle nhỏ và tránh phải nâng cấp thư viện mỗi khi nhà cung cấp đổi API.
 *
 * Mọi nhà cung cấp đều được yêu cầu trả về JSON theo schema. Nếu một nhà cung cấp
 * từ chối tham số "structured output" (400/422), ta tự hạ xuống chế độ chỉ-prompt
 * (prompt đã mô tả sẵn schema) thay vì báo lỗi cho người dùng.
 */

export type AiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_AUTH"
  | "AI_RATE_LIMIT"
  | "AI_MODEL_NOT_FOUND"
  | "AI_BAD_REQUEST"
  | "AI_TIMEOUT"
  | "AI_OVERLOADED"
  | "AI_UPSTREAM"
  | "AI_RESPONSE";

export class AiError extends Error {
  readonly code: AiErrorCode;
  /** Mã HTTP nên trả về cho client. */
  readonly status: number;
  readonly detail?: string;
  readonly retryable: boolean;

  constructor(code: AiErrorCode, message: string, options?: { detail?: string; retryable?: boolean }) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.detail = options?.detail;
    this.retryable = options?.retryable ?? false;
    this.status = STATUS_BY_CODE[code];
  }
}

const STATUS_BY_CODE: Record<AiErrorCode, number> = {
  AI_NOT_CONFIGURED: 503,
  AI_AUTH: 401,
  AI_RATE_LIMIT: 429,
  AI_MODEL_NOT_FOUND: 404,
  AI_BAD_REQUEST: 400,
  AI_TIMEOUT: 504,
  AI_OVERLOADED: 503,
  AI_UPSTREAM: 502,
  AI_RESPONSE: 502,
};

export interface AiConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  /** Chỉ dùng cho endpoint tương thích OpenAI (ví dụ OpenRouter, Ollama…). */
  baseUrl?: string;
}

export interface AiRequest {
  system: string;
  user: string;
  /** JSON Schema (tập con tương thích mọi nhà cung cấp). */
  schema: Record<string, unknown>;
  /** Mô tả schema dạng văn bản, chỉ nối vào system prompt khi không dùng được structured output. */
  schemaHint: string;
  schemaName: string;
  maxOutputTokens: number;
  timeoutMs?: number;
  /** Đặt false để không thử lại cùng một model (khi đã có model dự phòng để chuyển sang). */
  allowRetry?: boolean;
}

export interface AiResponse {
  text: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  /** true nếu phải hạ cấp khỏi chế độ structured output gốc. */
  degraded?: boolean;
  /** true nếu nhà cung cấp báo kết quả bị cắt vì chạm giới hạn độ dài. */
  incomplete?: boolean;
}

const DEFAULT_TIMEOUT_MS = 55_000;

/** System prompt dùng khi phải hạ cấp khỏi structured output: nối thêm mô tả schema. */
function systemWithSchemaHint(req: AiRequest): string {
  return `${req.system}\n\n${req.schemaHint}`;
}

/* ------------------------------------------------------------------ */
/* Tiện ích                                                            */
/* ------------------------------------------------------------------ */

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function normalizeBase(url: string): string {
  return url.replace(/\/+$/, "");
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

interface HttpResult {
  ok: boolean;
  status: number;
  data: unknown;
  text: string;
  /** Giá trị header Retry-After (giây hoặc HTTP-date), nếu nhà cung cấp gửi kèm. */
  retryAfter?: string;
}

const MAX_ATTEMPTS = 3;
/** Chỉ thử lại khi lần đầu thất bại nhanh, để tổng thời gian không vượt ngân sách của route. */
const RETRY_BUDGET_MS = 20_000;
const RATE_LIMIT_DEFAULT_WAIT_MS = 12_000;
const RATE_LIMIT_MAX_WAIT_MS = 20_000;

/** Thời gian nên chờ trước khi thử lại sau lỗi 429; `null` nghĩa là không nên thử lại. */
function rateLimitWaitMs(res: HttpResult): number | null {
  const raw = res.retryAfter?.trim();
  if (!raw) return RATE_LIMIT_DEFAULT_WAIT_MS;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return null; // dạng HTTP-date: không đoán được
  if (seconds * 1000 > RATE_LIMIT_MAX_WAIT_MS) return null; // phải chờ quá lâu → báo lỗi cho người dùng
  return Math.max(seconds * 1000, 1000);
}

async function postJsonOnce(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<HttpResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      text,
      retryAfter: res.headers.get("retry-after") ?? undefined,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw new AiError("AI_UPSTREAM", "Yêu cầu đã bị hủy.", { detail: "client aborted" });
    }
    if (controller.signal.aborted) {
      throw new AiError("AI_TIMEOUT", "Nhà cung cấp AI phản hồi quá chậm (quá thời gian chờ).");
    }
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    throw new AiError("AI_UPSTREAM", "Không kết nối được tới nhà cung cấp AI.", {
      detail,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * POST JSON, tự thử lại (tối đa 2 lần) khi gặp lỗi mạng, 5xx (trừ 503/529 quá tải),
 * hoặc 429 (giới hạn tốc độ).
 * Với 429, thời gian chờ lấy từ header `Retry-After` (mặc định 12 giây, tối đa 20 giây);
 * nếu nhà cung cấp yêu cầu chờ lâu hơn thì trả lỗi ngay để người dùng không phải đợi.
 */
async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  req: AiRequest,
  signal?: AbortSignal,
): Promise<HttpResult> {
  const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const startedAt = Date.now();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const canRetry = req.allowRetry !== false && attempt < MAX_ATTEMPTS - 1 && !signal?.aborted;
    const withinBudget = Date.now() - startedAt < RETRY_BUDGET_MS;
    try {
      const result = await postJsonOnce(url, headers, body, timeoutMs, signal);
      if (!result.ok && canRetry && withinBudget) {
        // 503/529 là "model đang quá tải": thử lại ngay cùng model gần như vô ích.
        if (result.status >= 500 && result.status !== 503 && result.status !== 529) {
          await sleep(1200, signal);
          continue;
        }
        if (result.status === 429) {
          const wait = rateLimitWaitMs(result);
          if (wait !== null) {
            await sleep(wait, signal);
            continue;
          }
        }
      }
      return result;
    } catch (err) {
      const retryable = err instanceof AiError && err.retryable && canRetry && withinBudget;
      if (!retryable) throw err;
      await sleep(1200, signal);
    }
  }
  throw new AiError("AI_UPSTREAM", "Không kết nối được tới nhà cung cấp AI.");
}

function extractErrorMessage(data: unknown, text: string): string {
  const root = asRecord(data);
  const error = root ? asRecord(root.error) : null;
  const candidates = [error?.message, root?.message, root?.detail];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return text.slice(0, 400).trim();
}

const AUTH_HINT = /api[\s_-]?key|API_KEY_INVALID|API_KEY_SERVICE_BLOCKED|authentication|unauthorized|permission/i;

function toAiError(provider: ProviderId, res: HttpResult): AiError {
  const detail = extractErrorMessage(res.data, res.text) || `HTTP ${res.status}`;
  const tag = `[${provider}] ${detail}`;

  if (res.status === 401 || res.status === 403) {
    return new AiError("AI_AUTH", "API key không hợp lệ hoặc không có quyền truy cập.", { detail: tag });
  }
  if (res.status === 429) {
    return new AiError("AI_RATE_LIMIT", "Nhà cung cấp AI đang giới hạn tốc độ. Hãy thử lại sau ít phút.", {
      detail: tag,
    });
  }
  if (res.status === 404) {
    return new AiError("AI_MODEL_NOT_FOUND", "Không tìm thấy mô hình AI đã cấu hình.", { detail: tag });
  }
  // 503/529: model đang quá tải tạm thời (ví dụ Gemini báo "currently experiencing high demand").
  if (res.status === 503 || res.status === 529) {
    return new AiError("AI_OVERLOADED", "Model AI đang quá tải tạm thời. Hãy thử lại sau vài phút.", {
      detail: tag,
    });
  }
  if (res.status === 400 || res.status === 422) {
    if (AUTH_HINT.test(detail)) {
      return new AiError("AI_AUTH", "API key không hợp lệ hoặc không có quyền truy cập.", { detail: tag });
    }
    return new AiError("AI_BAD_REQUEST", "Nhà cung cấp AI từ chối yêu cầu.", { detail: tag });
  }
  return new AiError("AI_UPSTREAM", "Nhà cung cấp AI đang gặp sự cố.", { detail: tag });
}

function isEndpointMissing(status: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

/* ------------------------------------------------------------------ */
/* Google Gemini — Interactions API (v1beta), fallback generateContent */
/* ------------------------------------------------------------------ */

function collectText(node: unknown, out: string[]): void {
  if (typeof node === "string") {
    out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, out);
    return;
  }
  const rec = asRecord(node);
  if (!rec) return;
  if (rec.thought === true || rec.type === "thought" || rec.type === "thinking") return;
  if (typeof rec.text === "string") {
    out.push(rec.text);
    return;
  }
  if (typeof rec.value === "string" && (rec.type === "text" || rec.type === undefined)) {
    out.push(rec.value);
  }
}

function extractGeminiText(data: unknown): string {
  const root = asRecord(data);
  if (!root) return "";
  if (typeof root.output_text === "string" && root.output_text.trim()) return root.output_text;

  const chunks: string[] = [];
  const steps = asArray(root.steps).length ? asArray(root.steps) : asArray(root.outputs);
  for (const step of steps) {
    const rec = asRecord(step);
    if (!rec) continue;
    const type = rec.type;
    if (typeof type === "string" && !["model_output", "output", "message"].includes(type)) continue;
    collectText(rec.content ?? rec.parts ?? rec.text, chunks);
  }
  if (!chunks.length) {
    // Dạng cũ của generateContent: candidates[0].content.parts[].text
    const candidates = asArray(root.candidates);
    const first = asRecord(candidates[0]);
    const content = first ? asRecord(first.content) : null;
    if (content) collectText(content.parts, chunks);
  }
  return chunks.join("").trim();
}

function extractGeminiUsage(data: unknown): AiResponse["usage"] {
  const root = asRecord(data);
  if (!root) return undefined;
  const usage = asRecord(root.usage) ?? asRecord(root.usageMetadata);
  if (!usage) return undefined;
  // Interactions API dùng total_*; generateContent dùng usageMetadata.*TokenCount.
  const inputTokens =
    asNumber(usage.total_input_tokens) ?? asNumber(usage.input_tokens) ?? asNumber(usage.promptTokenCount);
  const outputTokens =
    asNumber(usage.total_output_tokens) ?? asNumber(usage.output_tokens) ?? asNumber(usage.candidatesTokenCount);
  return inputTokens !== undefined || outputTokens !== undefined ? { inputTokens, outputTokens } : undefined;
}

/** Schema dạng OpenAPI (chữ HOA) cho generateContent. */
function toLegacyGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toLegacyGeminiSchema);
  const rec = asRecord(node);
  if (!rec) return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rec)) {
    if (key === "additionalProperties") continue;
    if (key === "type" && typeof value === "string") {
      out.type = value.toUpperCase();
      continue;
    }
    out[key] = toLegacyGeminiSchema(value);
  }
  return out;
}

async function callGeminiLegacy(
  base: string,
  cfg: AiConfig,
  req: AiRequest,
  signal?: AbortSignal,
): Promise<AiResponse> {
  const url = `${base}/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{ role: "user", parts: [{ text: req.user }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: toLegacyGeminiSchema(req.schema),
      maxOutputTokens: req.maxOutputTokens,
    },
  };
  const res = await postJson(
    url,
    { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
    body,
    req,
    signal,
  );
  if (!res.ok) throw toAiError("gemini", res);
  const text = extractGeminiText(res.data);
  if (!text) throw new AiError("AI_RESPONSE", "Gemini không trả về nội dung.", { detail: res.text.slice(0, 300) });
  return { text, model: cfg.model, usage: extractGeminiUsage(res.data), degraded: true };
}

const GEMINI_THINKING_LEVELS = ["low", "medium", "high", "xhigh"] as const;

/**
 * Mức suy nghĩ của Gemini (mặc định `low`: nhanh và đủ cho việc phân tích câu có cấu trúc).
 * Tăng lên `medium`/`high` nếu muốn kỹ hơn, đổi lại thời gian chờ và chi phí token sẽ cao hơn.
 * (`minimal` không dùng được trên Gemini 4.)
 */
export function geminiThinkingLevel(): string {
  const value = process.env.AI_THINKING_LEVEL?.trim().toLowerCase();
  return value && (GEMINI_THINKING_LEVELS as readonly string[]).includes(value) ? value : "low";
}

async function callGemini(cfg: AiConfig, req: AiRequest, signal?: AbortSignal): Promise<AiResponse> {
  const base = normalizeBase(cfg.baseUrl || "https://generativelanguage.googleapis.com/v1beta");
  const headers = { "content-type": "application/json", "x-goog-api-key": cfg.apiKey };
  const url = `${base}/interactions`;

  const common = {
    model: cfg.model,
    system_instruction: req.system,
    input: req.user,
    store: false,
  };
  const responseFormat = { type: "text", mime_type: "application/json", schema: req.schema };

  // Interactions API đặt thinking_level và max_output_tokens trong generation_config.
  // Gemini 4 bỏ qua temperature/top_p/top_k nên không gửi (tránh lỗi 400 khi tham số không hợp lệ).
  // Nếu một trường tùy chọn bị từ chối, ta hạ dần: bỏ generation_config → bỏ luôn response_format
  // (khi đó chỉ dựa vào schema đã mô tả trong prompt).
  const variants: Array<{ body: Record<string, unknown>; degraded: boolean }> = [
    {
      body: {
        ...common,
        response_format: responseFormat,
        generation_config: { thinking_level: geminiThinkingLevel(), max_output_tokens: req.maxOutputTokens },
      },
      degraded: false,
    },
    { body: { ...common, response_format: responseFormat }, degraded: false },
    { body: { ...common, system_instruction: systemWithSchemaHint(req) }, degraded: true },
  ];

  let res: HttpResult | null = null;
  let degraded = false;
  for (const variant of variants) {
    const attempt = await postJson(url, headers, variant.body, req, signal);
    if (attempt.ok) {
      res = attempt;
      degraded = variant.degraded;
      break;
    }
    res = attempt;
    if (isEndpointMissing(attempt.status)) return callGeminiLegacy(base, cfg, req, signal);
    const isValidation = attempt.status === 400 || attempt.status === 422;
    if (!isValidation) break;
    if (AUTH_HINT.test(extractErrorMessage(attempt.data, attempt.text))) break;
  }

  if (!res || !res.ok) throw toAiError("gemini", res as HttpResult);

  const root = asRecord(res.data);
  const status = typeof root?.status === "string" ? root.status : "";
  const text = extractGeminiText(res.data);
  if (!text) {
    if (status === "incomplete") {
      throw new AiError("AI_RESPONSE", "Gemini trả về kết quả chưa đầy đủ (chạm giới hạn độ dài). Hãy thử lại với ít câu hơn.");
    }
    // Có thể response không có bước văn bản (bị chặn, hoặc API trả về dạng khác) → thử generateContent.
    return callGeminiLegacy(base, cfg, req, signal);
  }
  return {
    text,
    model: cfg.model,
    usage: extractGeminiUsage(res.data),
    degraded,
    incomplete: status === "incomplete",
  };
}

/* ------------------------------------------------------------------ */
/* OpenAI / OpenAI-compatible — Chat Completions                       */
/* ------------------------------------------------------------------ */

async function callOpenAi(
  cfg: AiConfig,
  req: AiRequest,
  signal: AbortSignal | undefined,
  compatible: boolean,
): Promise<AiResponse> {
  const base = normalizeBase(cfg.baseUrl || "https://api.openai.com/v1");
  const headers = { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` };
  const url = `${base}/chat/completions`;

  const messages = [
    { role: "system", content: req.system },
    { role: "user", content: req.user },
  ];
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages,
    response_format: {
      type: "json_schema",
      json_schema: { name: req.schemaName, strict: true, schema: req.schema },
    },
  };
  if (compatible) body.max_tokens = req.maxOutputTokens;

  let res = await postJson(url, headers, body, req, signal);
  let degraded = false;

  if (!res.ok && (res.status === 400 || res.status === 422)) {
    const detail = extractErrorMessage(res.data, res.text);
    if (AUTH_HINT.test(detail)) throw toAiError(cfg.provider, res);
    // Gateway không hỗ trợ json_schema / max_tokens → bỏ tham số tùy chọn, chỉ dựa vào prompt.
    const retry = await postJson(
      url,
      headers,
      { model: cfg.model, messages: [{ role: "system", content: systemWithSchemaHint(req) }, { role: "user", content: req.user }] },
      req,
      signal,
    );
    if (retry.ok) {
      res = retry;
      degraded = true;
    }
  }

  if (!res.ok) throw toAiError(cfg.provider, res);

  const root = asRecord(res.data);
  const choices = root ? asArray(root.choices) : [];
  const first = asRecord(choices[0]);
  const message = first ? asRecord(first.message) : null;
  const refusal = message?.refusal;
  if (typeof refusal === "string" && refusal.trim()) {
    throw new AiError("AI_RESPONSE", "Mô hình AI từ chối phân tích nội dung này.", { detail: refusal });
  }
  const content = message?.content ?? first?.text;
  const text = typeof content === "string" ? content.trim() : "";
  if (!text) {
    throw new AiError("AI_RESPONSE", "Mô hình AI không trả về nội dung.", { detail: res.text.slice(0, 300) });
  }

  const usage = root ? asRecord(root.usage) : null;
  return {
    text,
    model: cfg.model,
    usage: usage
      ? { inputTokens: asNumber(usage.prompt_tokens), outputTokens: asNumber(usage.completion_tokens) }
      : undefined,
    degraded,
    incomplete: first?.finish_reason === "length",
  };
}

/* ------------------------------------------------------------------ */
/* Anthropic — Messages API với JSON outputs (output_config.format)     */
/* ------------------------------------------------------------------ */

async function callAnthropic(cfg: AiConfig, req: AiRequest, signal?: AbortSignal): Promise<AiResponse> {
  const base = normalizeBase(cfg.baseUrl || "https://api.anthropic.com/v1");
  const headers = {
    "content-type": "application/json",
    "x-api-key": cfg.apiKey,
    "anthropic-version": "2023-06-01",
  };
  const url = `${base}/messages`;

  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: req.maxOutputTokens,
    system: req.system,
    messages: [{ role: "user", content: req.user }],
    output_config: { format: { type: "json_schema", schema: req.schema } },
  };

  let res = await postJson(url, headers, body, req, signal);
  let degraded = false;

  if (!res.ok && (res.status === 400 || res.status === 422)) {
    const detail = extractErrorMessage(res.data, res.text);
    if (AUTH_HINT.test(detail)) throw toAiError("anthropic", res);
    // API chưa hỗ trợ output_config → bỏ và dựa vào mô tả schema trong prompt.
    delete body.output_config;
    const retry = await postJson(url, headers, { ...body, system: systemWithSchemaHint(req) }, req, signal);
    if (retry.ok) {
      res = retry;
      degraded = true;
    }
  }

  if (!res.ok) throw toAiError("anthropic", res);

  const root = asRecord(res.data);
  const stopReason = typeof root?.stop_reason === "string" ? root.stop_reason : "";
  if (stopReason === "refusal") {
    throw new AiError("AI_RESPONSE", "Mô hình AI từ chối phân tích nội dung này.");
  }
  const chunks: string[] = [];
  for (const block of root ? asArray(root.content) : []) {
    const rec = asRecord(block);
    if (rec?.type === "text" && typeof rec.text === "string") chunks.push(rec.text);
  }
  const text = chunks.join("").trim();
  if (!text) {
    throw new AiError("AI_RESPONSE", "Mô hình AI không trả về nội dung.", { detail: res.text.slice(0, 300) });
  }

  const usage = root ? asRecord(root.usage) : null;
  return {
    text,
    model: cfg.model,
    usage: usage
      ? { inputTokens: asNumber(usage.input_tokens), outputTokens: asNumber(usage.output_tokens) }
      : undefined,
    degraded,
    incomplete: stopReason === "max_tokens",
  };
}

/* ------------------------------------------------------------------ */

/**
 * Model dự phòng theo chất lượng giảm dần, dùng khi model chính quá tải (5xx),
 * hết lượt (429) hoặc không còn khả dụng (404). Mỗi model có quota riêng.
 */
const DEFAULT_FALLBACK_MODELS: Partial<Record<ProviderId, readonly string[]>> = {
  gemini: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
};

/**
 * Danh sách model dự phòng cho cấu hình hiện tại (không gồm model chính).
 * `AI_FALLBACK_MODELS` ghi đè mặc định: danh sách phân tách bằng dấu phẩy;
 * đặt chuỗi rỗng để tắt hẳn. Endpoint Gemini tùy chỉnh (baseUrl) không có mặc định.
 */
export function fallbackModels(cfg: AiConfig): string[] {
  const override = process.env.AI_FALLBACK_MODELS;
  const list =
    override !== undefined
      ? override.split(",").map((model) => model.trim()).filter(Boolean)
      : cfg.baseUrl
        ? []
        : (DEFAULT_FALLBACK_MODELS[cfg.provider] ?? []);
  return list.filter((model) => model !== cfg.model);
}

export async function callAi(cfg: AiConfig, req: AiRequest, signal?: AbortSignal): Promise<AiResponse> {
  switch (cfg.provider) {
    case "gemini":
      return callGemini(cfg, req, signal);
    case "openai":
      return callOpenAi(cfg, req, signal, false);
    case "openai-compatible":
      return callOpenAi(cfg, req, signal, true);
    case "anthropic":
      return callAnthropic(cfg, req, signal);
    default:
      throw new AiError("AI_NOT_CONFIGURED", "Nhà cung cấp AI không được hỗ trợ.");
  }
}
