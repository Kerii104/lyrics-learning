import { PROVIDER_IDS, type AiStatus, type ProviderId } from "@/lib/types";

import { AiError, type AiConfig } from "./providers";

/**
 * Cấu hình AI được giải quyết theo thứ tự:
 *   1. Key do người dùng nhập trên trình duyệt (header x-ai-*, không lưu trên máy chủ).
 *   2. Biến môi trường của máy chủ (AI_PROVIDER / AI_MODEL / *_API_KEY).
 */

interface ProviderInfo {
  id: ProviderId;
  label: string;
  defaultModel: string;
  keyEnv: string[];
  /** Người dùng có được tự nhập key cho nhà cung cấp này trên giao diện không. */
  byok: boolean;
}

export const PROVIDER_INFO: readonly ProviderInfo[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-4-hydrogen",
    keyEnv: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
    byok: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-6.2-sol",
    keyEnv: ["OPENAI_API_KEY"],
    byok: true,
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    defaultModel: "claude-sonnet-5-5",
    keyEnv: ["ANTHROPIC_API_KEY"],
    byok: true,
  },
  {
    id: "openai-compatible",
    label: "OpenAI-compatible",
    defaultModel: "",
    keyEnv: ["AI_API_KEY"],
    byok: false,
  },
];

export const HEADER_PROVIDER = "x-ai-provider";
export const HEADER_KEY = "x-ai-key";
export const HEADER_MODEL = "x-ai-model";

function info(id: ProviderId): ProviderInfo {
  const found = PROVIDER_INFO.find((p) => p.id === id);
  if (!found) throw new AiError("AI_NOT_CONFIGURED", `Nhà cung cấp AI không hợp lệ: ${id}`);
  return found;
}

function isProviderId(value: string | undefined | null): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

function envKey(id: ProviderId): string | undefined {
  const candidate = id === "openai-compatible" ? process.env.AI_API_KEY : info(id).keyEnv.map((k) => process.env[k]).find(Boolean);
  return candidate?.trim() || undefined;
}

function detectEnvProvider(): ProviderId | undefined {
  return PROVIDER_INFO.find((p) => envKey(p.id))?.id;
}

function envConfig(): AiConfig | null {
  const explicit = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (explicit && !isProviderId(explicit)) return null;
  const provider = explicit ? (explicit as ProviderId) : detectEnvProvider();
  if (!provider) return null;

  const apiKey = envKey(provider);
  if (!apiKey) return null;

  const baseUrl = process.env.AI_BASE_URL?.trim() || undefined;
  const model = process.env.AI_MODEL?.trim() || info(provider).defaultModel;
  if (provider === "openai-compatible" && (!baseUrl || !model)) return null;
  if (!model) return null;

  return { provider, apiKey, model, baseUrl };
}

export function resolveAiConfig(headers?: Headers): AiConfig {
  const userKey = headers?.get(HEADER_KEY)?.trim();
  if (userKey) {
    const requested = headers?.get(HEADER_PROVIDER)?.trim().toLowerCase();
    const provider = isProviderId(requested) ? requested : (detectEnvProvider() ?? "gemini");
    if (!info(provider).byok) {
      throw new AiError(
        "AI_NOT_CONFIGURED",
        "Endpoint tương thích OpenAI chỉ có thể cấu hình bằng biến môi trường trên máy chủ.",
      );
    }
    const model = headers?.get(HEADER_MODEL)?.trim() || info(provider).defaultModel;
    return { provider, apiKey: userKey, model };
  }

  const config = envConfig();
  if (!config) {
    throw new AiError(
      "AI_NOT_CONFIGURED",
      "Chưa cấu hình API key AI. Hãy thêm GEMINI_API_KEY (hoặc OPENAI_API_KEY / ANTHROPIC_API_KEY) vào biến môi trường, hoặc nhập key của bạn trong phần Cài đặt.",
    );
  }
  return config;
}

export function getServerAiStatus(): AiStatus {
  const config = envConfig();
  return {
    configured: Boolean(config),
    provider: config?.provider ?? null,
    model: config?.model ?? null,
    defaults: PROVIDER_INFO.map((p) => ({
      id: p.id,
      label: p.label,
      defaultModel: p.defaultModel,
      byok: p.byok,
    })),
  };
}
