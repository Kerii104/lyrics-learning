import type { LyricsSearchResult, Song } from "@/lib/types";

import { cleanTrack } from "./clean";
import { parseLyrics } from "./parse";
import { lrclibSongId } from "./query";
import { fetchUpstream, LyricsError } from "./shared";

/**
 * Nguồn lời bài hát: LRCLIB (https://lrclib.net) — API miễn phí, không cần key,
 * có cả lời thường và lời đồng bộ (LRC). Máy chủ đóng vai trò proxy để:
 *  - tránh lỗi CORS và che giấu header User-Agent,
 *  - lọc bản ghi rỗng, làm sạch tên bài và loại trùng,
 *  - cache kết quả (Next.js Data Cache).
 */

interface LrclibRecord {
  id: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const BASE = (process.env.LRCLIB_BASE_URL || "https://lrclib.net").replace(/\/+$/, "");
const SEARCH_REVALIDATE_SEC = 60 * 60;
const LYRICS_REVALIDATE_SEC = 24 * 60 * 60;

function hasLyrics(record: LrclibRecord): boolean {
  return Boolean(record.plainLyrics?.trim() || record.syncedLyrics?.trim());
}

function toSearchResult(record: LrclibRecord): LyricsSearchResult | null {
  if (!record || typeof record.id !== "number") return null;
  if (record.instrumental || !hasLyrics(record)) return null;

  const { title, artist } = cleanTrack(record.trackName || record.name || "", record.artistName || "");
  if (!title) return null;

  return {
    id: lrclibSongId(record.id),
    title,
    artist,
    album: record.albumName?.trim() || "",
    duration: typeof record.duration === "number" ? record.duration : null,
    synced: Boolean(record.syncedLyrics?.trim()),
    source: "lrclib",
  };
}

export async function searchLrclib(query: string): Promise<LyricsSearchResult[]> {
  const res = await fetchUpstream(`${BASE}/api/search?q=${encodeURIComponent(query)}`, {
    label: "LRCLIB",
    accept: "application/json",
    revalidate: SEARCH_REVALIDATE_SEC,
  });
  if (!res) return [];

  const data: unknown = await res.json();
  if (!Array.isArray(data)) return [];

  const results: LyricsSearchResult[] = [];
  const seen = new Set<string>();

  for (const record of data as LrclibRecord[]) {
    const result = toSearchResult(record);
    if (!result) continue;

    const key = `${result.title.toLowerCase()}␟${result.artist.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    results.push(result);
  }

  return results;
}

export async function getLrclibLyrics(id: number): Promise<Song> {
  const res = await fetchUpstream(`${BASE}/api/get/${id}`, {
    label: "LRCLIB",
    accept: "application/json",
    revalidate: LYRICS_REVALIDATE_SEC,
  });
  if (!res) {
    throw new LyricsError("LYRICS_NOT_FOUND", "Không tìm thấy lời bài hát này trên LRCLIB.");
  }

  const data = (await res.json()) as LrclibRecord | null;
  if (!data || typeof data !== "object") {
    throw new LyricsError("LYRICS_NOT_FOUND", "Không tìm thấy lời bài hát này trên LRCLIB.");
  }

  const plain = data.plainLyrics?.trim() || data.syncedLyrics?.trim() || "";
  if (!plain) {
    throw new LyricsError("LYRICS_NOT_FOUND", "Bản ghi này không có lời bài hát.");
  }

  const { title, artist } = cleanTrack(data.trackName || data.name || "", data.artistName || "");
  return {
    id: lrclibSongId(data.id),
    title,
    artist,
    album: data.albumName?.trim() || "",
    duration: typeof data.duration === "number" ? data.duration : null,
    source: "lrclib",
    items: parseLyrics(plain),
  };
}
