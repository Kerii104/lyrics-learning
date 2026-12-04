import type {
  AiStatus,
  AnalyzeRequest,
  AnalyzeResponse,
  ApiErrorBody,
  LyricsSearchResult,
  ProviderId,
  Song,
} from "@/lib/types";

import type { AiSettings } from "./settings";

/** Lỗi có mã để giao diện dịch sang ngôn ngữ đang chọn. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly detail?: string;

  constructor(code: string, message: string, status: number, detail?: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

function aiHeaders(settings: AiSettings): Record<string, string> {
  if (!settings.apiKey.trim()) return {};
  return {
    "x-ai-provider": settings.provider,
    "x-ai-key": settings.apiKey.trim(),
    ...(settings.model.trim() ? { "x-ai-model": settings.model.trim() } : {}),
  };
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new ApiError("NETWORK", "Network error", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const body = data as ApiErrorBody | null;
    throw new ApiError(
      body?.error?.code || "UNKNOWN",
      body?.error?.message || res.statusText || "Request failed",
      res.status,
      body?.error?.detail,
    );
  }
  return data as T;
}

export async function searchLyrics(query: string, signal?: AbortSignal): Promise<LyricsSearchResult[]> {
  const data = await requestJson<{ results: LyricsSearchResult[] }>(
    `/api/lyrics/search?q=${encodeURIComponent(query)}`,
    { signal },
  );
  return data.results;
}

export async function fetchSong(id: string, signal?: AbortSignal, title?: string): Promise<Song> {
  const query = title ? `?title=${encodeURIComponent(title)}` : "";
  const data = await requestJson<{ song: Song }>(`/api/lyrics/${encodeURIComponent(id)}${query}`, { signal });
  return data.song;
}

export async function analyzeLyrics(
  payload: AnalyzeRequest,
  settings: AiSettings,
  signal?: AbortSignal,
): Promise<AnalyzeResponse> {
  return requestJson<AnalyzeResponse>("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", ...aiHeaders(settings) },
    body: JSON.stringify(payload),
    signal,
  });
}

export async function fetchAiStatus(): Promise<AiStatus> {
  return requestJson<AiStatus>("/api/ai/status");
}

export interface AiTestResult {
  ok: boolean;
  provider: ProviderId;
  model: string;
  latencyMs: number;
  degraded: boolean;
}

export async function testAiConnection(settings: AiSettings): Promise<AiTestResult> {
  return requestJson<AiTestResult>("/api/ai/test", {
    method: "POST",
    headers: { "content-type": "application/json", ...aiHeaders(settings) },
    body: JSON.stringify({}),
  });
}
