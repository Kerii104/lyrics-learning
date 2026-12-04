import { parseSongId } from "@/lib/lyrics/query";

/** Bài hát ghi trong thanh địa chỉ: `?song=lrclib:123&title=...`. */
export interface SongLocation {
  id: string;
  title?: string;
}

/** Đọc bài hát từ query string; trả về null nếu không có hoặc id không hợp lệ. */
export function readSongFromSearch(search: string): SongLocation | null {
  const params = new URLSearchParams(search);
  const id = params.get("song");
  if (!id || !parseSongId(id)) return null;
  const title = params.get("title");
  return { id, title: title ?? undefined };
}

/**
 * Ghi bài hát đang mở vào thanh địa chỉ (không tải lại trang) để tải lại trang vẫn mở lại
 * đúng bài. `id = null` (đóng bài hát, hoặc bài dán thủ công) thì bỏ tham số `song`.
 */
export function writeSongToUrl(id: string | null, title?: string): void {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);
  const params = new URLSearchParams(url.search);
  if (id) {
    params.set("song", id);
    if (title) params.set("title", title);
    else params.delete("title");
  } else {
    params.delete("song");
    params.delete("title");
  }

  // Giữ dấu ":" trong id cho dễ đọc: ?song=lrclib:7811950 thay vì ?song=lrclib%3A7811950.
  const query = params
    .toString()
    .replace(/(^|&)song=([^&]*)/, (_, sep: string, value: string) => `${sep}song=${value.replace(/%3A/gi, ":")}`);
  const next = `${url.pathname}${query ? `?${query}` : ""}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next === current) return;
  window.history.replaceState(null, "", next);
}
