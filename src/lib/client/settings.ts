import type { ProviderId } from "@/lib/types";

/** Cấu hình AI do người dùng nhập trên trình duyệt (chỉ lưu trong localStorage). */
export interface AiSettings {
  provider: ProviderId;
  apiKey: string;
  model: string;
}

export const SETTINGS_KEY = "uk-ai-settings";

export const DEFAULT_AI_SETTINGS: AiSettings = { provider: "gemini", apiKey: "", model: "" };

export function parseAiSettings(raw: string): AiSettings {
  if (!raw) return DEFAULT_AI_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return {
      provider: (parsed.provider as ProviderId) || DEFAULT_AI_SETTINGS.provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function serializeAiSettings(settings: AiSettings): string {
  return JSON.stringify(settings);
}
