import type { LineAnalysis, Song } from "@/lib/types";

/**
 * Lưu phiên học hiện tại (bài hát đang mở, các câu đã chọn, kết quả phân tích) vào
 * sessionStorage: tải lại trang (F5) không mất kết quả, nhưng đóng tab thì xóa.
 */

const KEY = "uk-session";
const VERSION = 1;

export interface SessionSnapshot {
  version: number;
  song: Song | null;
  /** Các chỉ số dòng đang được chọn. */
  selected: number[];
  /** Kết quả phân tích theo khóa `${ngôn ngữ}:${chỉ số dòng}`. */
  results: Record<string, LineAnalysis>;
  /** Khóa của các thẻ phân tích đang thu gọn. */
  collapsed: string[];
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Trình duyệt chặn storage (ví dụ chế độ riêng tư nghiêm ngặt).
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSong(value: unknown): value is Song {
  return (
    isRecord(value) &&
    (value.id === null || typeof value.id === "string") &&
    typeof value.title === "string" &&
    typeof value.artist === "string" &&
    typeof value.source === "string" &&
    Array.isArray(value.items)
  );
}

/** Đọc bản lưu phiên; trả về null nếu chưa có, hỏng, hoặc thuộc phiên bản khác. */
export function readSession(): SessionSnapshot | null {
  const store = storage();
  if (!store) return null;

  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;

    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.version !== VERSION) return null;
    if (data.song !== null && !isSong(data.song)) return null;
    if (!Array.isArray(data.selected) || !isRecord(data.results) || !Array.isArray(data.collapsed)) {
      return null;
    }

    return {
      version: VERSION,
      song: data.song as Song | null,
      selected: data.selected.filter((value): value is number => Number.isInteger(value)),
      results: data.results as Record<string, LineAnalysis>,
      collapsed: data.collapsed.filter((value): value is string => typeof value === "string"),
    };
  } catch {
    return null;
  }
}

/** Ghi bản lưu phiên; bỏ qua nếu bộ nhớ đầy hoặc bị chặn. */
export function writeSession(snapshot: Omit<SessionSnapshot, "version">): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify({ version: VERSION, ...snapshot }));
  } catch {
    // Bộ nhớ đầy: phiên trong bộ nhớ vẫn hoạt động, chỉ mất khả năng khôi phục sau khi tải lại.
  }
}

export function clearSession(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(KEY);
  } catch {
    // Bỏ qua.
  }
}
