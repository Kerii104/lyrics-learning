import type { LyricsSearchResult, Song } from "@/lib/types";

import { parseLyrics } from "./parse";
import { scoreName, vocaDbSongId } from "./query";
import { fetchUpstream, LyricsError } from "./shared";

/**
 * Nguồn lời bài hát: VocaDB (https://vocadb.net) — cơ sở dữ liệu cộng đồng cho nhạc Vocaloid,
 * UTAU và các ca sĩ ảo. Đây là nhóm bài mà LRCLIB thiếu nhiều nhất.
 *
 * API công khai, miễn phí cho mọi mục đích và không cần key. VocaDB chỉ yêu cầu cache kết quả,
 * gửi User-Agent riêng và ghi nguồn: https://wiki.vocadb.net/docs/public-api
 * (lời bài hát do người dùng đóng góp, thường trích từ trang của chính tác giả).
 */

interface VocaDbLyrics {
  id?: number;
  cultureCodes?: string[] | null;
  translationType?: string | null;
  source?: string | null;
  url?: string | null;
  value?: string | null;
}

interface VocaDbName {
  value?: string | null;
  language?: string | null;
}

interface VocaDbSong {
  id: number;
  name?: string | null;
  defaultName?: string | null;
  artistString?: string | null;
  lengthSeconds?: number | null;
  songType?: string | null;
  names?: VocaDbName[] | null;
  lyrics?: VocaDbLyrics[] | null;
}

const BASE = (process.env.VOCADB_BASE_URL || "https://vocadb.net").replace(/\/+$/, "");
const SEARCH_REVALIDATE_SEC = 60 * 60;
const LYRICS_REVALIDATE_SEC = 24 * 60 * 60;
const MAX_RESULTS = 15;
const FIELDS = "lyrics,names";

function isJapanese(lyrics: VocaDbLyrics): boolean {
  const codes = lyrics.cultureCodes ?? [];
  return codes.includes("ja") || codes.includes("und");
}

/** Chỉ lấy lời gốc tiếng Nhật; bỏ qua romaji và bản dịch. */
export function pickJapaneseLyrics(lyrics: VocaDbLyrics[] | null | undefined): VocaDbLyrics | null {
  if (!Array.isArray(lyrics)) return null;
  return (
    lyrics.find(
      (item) =>
        item &&
        typeof item.value === "string" &&
        item.value.trim() !== "" &&
        item.translationType === "Original" &&
        isJapanese(item),
    ) ?? null
  );
}

/** Một số bản ghi dùng thẻ HTML (<br>, <b>…) hoặc thực thể HTML. */
export function normalizeVocaDbLyrics(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\r\n?/g, "\n");
}

/**
 * Mọi tên của bài: tên tiếng Nhật đứng đầu, rồi tên mặc định và các tên khác (romaji, tiếng Anh…).
 * Nhiều bài Vocaloid có tên chính thức bằng romaji nhưng được ghi thêm bằng kana, ví dụ
 * "SHIAWASE FOR YOU!" / "しあわせふぉーゆー！！".
 */
function namesOf(song: VocaDbSong): string[] {
  const values = [song.name, song.defaultName, ...(song.names ?? []).map((item) => item?.value)];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const value of values) {
    const trimmed = (value ?? "").trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    names.push(trimmed);
  }
  return names;
}

/** Hiển thị tên khớp với từ khóa nhất; nếu hòa thì giữ tên tiếng Nhật. */
export function pickDisplayName(names: string[], query: string): string {
  let best = names[0] ?? "";
  let bestScore = -1;
  for (const candidate of names) {
    const score = scoreName(query, candidate);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

export async function searchVocaDb(query: string): Promise<LyricsSearchResult[]> {
  const params = new URLSearchParams({
    query,
    fields: FIELDS,
    maxResults: String(MAX_RESULTS),
    songTypes: "Original",
    nameMatchMode: "Auto",
    preferAccurateMatches: "true",
    lang: "Japanese",
  });

  const res = await fetchUpstream(`${BASE}/api/songs?${params.toString()}`, {
    label: "VocaDB",
    accept: "application/json",
    revalidate: SEARCH_REVALIDATE_SEC,
  });
  if (!res) return [];

  const data: unknown = await res.json();
  const items = (data as { items?: VocaDbSong[] } | null)?.items;
  if (!Array.isArray(items)) return [];

  const results: LyricsSearchResult[] = [];
  for (const song of items) {
    if (!song || typeof song.id !== "number") continue;
    if (!pickJapaneseLyrics(song.lyrics)) continue;

    const names = namesOf(song);
    const title = pickDisplayName(names, query);
    if (!title) continue;

    results.push({
      id: vocaDbSongId(song.id),
      title,
      artist: (song.artistString || "").trim(),
      album: "",
      duration: typeof song.lengthSeconds === "number" ? song.lengthSeconds : null,
      synced: false,
      source: "vocadb",
      // Các tên còn lại chỉ dùng để xếp hạng (người dùng có thể gõ bằng romaji hoặc kana).
      matchText: names.join(" "),
    });
  }

  return results;
}

export async function getVocaDbLyrics(id: number, preferredTitle?: string): Promise<Song> {
  const params = new URLSearchParams({ fields: FIELDS, lang: "Japanese" });
  const res = await fetchUpstream(`${BASE}/api/songs/${id}?${params.toString()}`, {
    label: "VocaDB",
    accept: "application/json",
    revalidate: LYRICS_REVALIDATE_SEC,
  });
  if (!res) {
    throw new LyricsError("LYRICS_NOT_FOUND", "Không tìm thấy lời bài hát này trên VocaDB.");
  }

  const data = (await res.json()) as VocaDbSong | null;
  if (!data || typeof data !== "object") {
    throw new LyricsError("LYRICS_NOT_FOUND", "Không tìm thấy lời bài hát này trên VocaDB.");
  }

  const picked = pickJapaneseLyrics(data.lyrics);
  if (!picked?.value) {
    throw new LyricsError("LYRICS_NOT_FOUND", "Bản ghi này không có lời tiếng Nhật trên VocaDB.");
  }

  // Giữ đúng tên bài mà người dùng vừa bấm (nếu là một trong các tên của bài).
  const names = namesOf(data);
  const title = preferredTitle && names.includes(preferredTitle) ? preferredTitle : (names[0] ?? "");

  return {
    id: vocaDbSongId(data.id),
    title,
    artist: (data.artistString || "").trim(),
    album: "",
    duration: typeof data.lengthSeconds === "number" ? data.lengthSeconds : null,
    source: "vocadb",
    url: `${BASE}/S/${data.id}`,
    items: parseLyrics(normalizeVocaDbLyrics(picked.value)),
  };
}
