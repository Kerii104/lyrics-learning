import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Language, LineAnalysis, ProviderId } from "@/lib/types";

import { PROMPT_VERSION } from "./prompt";

/**
 * Bộ nhớ đệm phân tích (2 tầng: RAM + file JSON).
 *  - Giúp chọn lại câu đã phân tích không tốn token.
 *  - Trên môi trường serverless chỉ đọc được (read-only FS), tầng file sẽ tự bỏ qua.
 */

const MAX_MEMORY_ENTRIES = 1000;
const memory = new Map<string, LineAnalysis>();

function cacheDir(): string {
  return process.env.AI_CACHE_DIR?.trim() || path.join(process.cwd(), ".cache", "analysis");
}

function remember(key: string, value: LineAnalysis): void {
  memory.set(key, value);
  if (memory.size > MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
}

/** Xóa tầng RAM (dùng cho kiểm thử). */
export function clearMemoryCache(): void {
  memory.clear();
}

export function hashLyrics(lines: string[]): string {
  return createHash("sha256").update(JSON.stringify(lines)).digest("hex").slice(0, 24);
}

export interface LineCacheKeyInput {
  language: Language;
  provider: ProviderId;
  model: string;
  title: string;
  artist: string;
  lyricsHash: string;
  line: string;
}

export function buildLineCacheKey(input: LineCacheKeyInput): string {
  const payload = [
    PROMPT_VERSION,
    input.language,
    input.provider,
    input.model,
    input.title,
    input.artist,
    input.lyricsHash,
    input.line,
  ];
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function cacheGet(key: string): Promise<LineAnalysis | null> {
  const hit = memory.get(key);
  if (hit) return hit;
  const dir = cacheDir();
  try {
    const raw = await readFile(path.join(dir, `${key}.json`), "utf8");
    const value = JSON.parse(raw) as LineAnalysis;
    remember(key, value);
    return value;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: LineAnalysis): Promise<void> {
  remember(key, value);
  // Chốt thư mục trước khi `await` để không bị đổi giữa chừng nếu cấu hình thay đổi.
  const dir = cacheDir();
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${key}.json`), JSON.stringify(value), "utf8");
  } catch {
    // Không ghi được file (read-only FS) thì chỉ dùng tầng RAM.
  }
}
