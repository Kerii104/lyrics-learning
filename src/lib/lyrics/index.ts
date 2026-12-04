import type { LyricsSearchResult, Song } from "@/lib/types";

import { getLrclibLyrics, searchLrclib } from "./lrclib";
import {
  buildLrclibQueries,
  buildVocaDbQueries,
  dedupeResults,
  hasStrongMatch,
  parseSongId,
  rankResults,
} from "./query";
import { LyricsError } from "./shared";
import { getVocaDbLyrics, searchVocaDb } from "./vocadb";

export { LyricsError, type LyricsErrorCode } from "./shared";
export { parseSongId } from "./query";

/**
 * Tổng hợp nhiều nguồn lời bài hát:
 *  - LRCLIB (mặc định): nhạc phổ thông, có lời đồng bộ LRC.
 *  - VocaDB (mặc định): nhạc Vocaloid / ca sĩ ảo — nhóm LRCLIB thiếu nhiều nhất.
 *
 * Một nguồn lỗi không làm hỏng cả lần tìm kiếm; chỉ báo lỗi khi không nguồn nào trả lời được.
 */

const MAX_RESULTS = 40;
/** Sau khi một truy vấn dự phòng trả về từng này kết quả thì không cần thử tiếp. */
const ENOUGH_FALLBACK_RESULTS = 5;

function queryDelayMs(): number {
  const value = Number(process.env.LYRICS_QUERY_DELAY_MS);
  return Number.isFinite(value) && value >= 0 ? value : 700;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * VocaDB chỉ khớp được tên bài, nên thử lần lượt các ứng viên tên bài và dừng ngay khi
 * đã có kết quả khớp đủ mọi từ khóa (tối đa 2 truy vấn).
 */
async function searchVocaDbAll(queries: string[], query: string): Promise<LyricsSearchResult[]> {
  const results: LyricsSearchResult[] = [];
  for (const candidate of queries) {
    results.push(...(await searchVocaDb(candidate)));
    if (hasStrongMatch(query, results)) break;
  }
  return results;
}

function toLyricsError(reason: unknown): LyricsError {
  if (reason instanceof LyricsError) return reason;
  return new LyricsError(
    "LYRICS_UPSTREAM",
    "Không thể tải kết quả tìm kiếm lời bài hát.",
    reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason),
  );
}

function unwrap(settled: PromiseSettledResult<LyricsSearchResult[]>): {
  results: LyricsSearchResult[];
  error: LyricsError | null;
} {
  if (settled.status === "fulfilled") return { results: settled.value, error: null };
  return { results: [], error: toLyricsError(settled.reason) };
}

export async function searchLyrics(query: string): Promise<LyricsSearchResult[]> {
  const lrclibQueries = buildLrclibQueries(query);
  const vdbQueries = buildVocaDbQueries(query);

  // Các nguồn chạy song song; mỗi nguồn tự quản lý timeout và cache của mình.
  const [lrclibSettled, vdbSettled] = await Promise.allSettled([
    searchLrclib(lrclibQueries[0]),
    vdbQueries.length > 0 ? searchVocaDbAll(vdbQueries, query) : Promise.resolve<LyricsSearchResult[]>([]),
  ]);

  const lrclib = unwrap(lrclibSettled);
  const vdb = unwrap(vdbSettled);

  // LRCLIB chỉ tìm theo chuỗi liền: nếu chưa có kết quả khớp đủ mọi từ khóa thì thử các
  // truy vấn "khoan dung" hơn (chỉ tên bài, từng từ), chạy tuần tự để không bị giới hạn tần suất.
  if (!lrclib.error && lrclibQueries.length > 1 && !hasStrongMatch(query, lrclib.results)) {
    for (const fallback of lrclibQueries.slice(1)) {
      await delay(queryDelayMs());
      try {
        const extra = await searchLrclib(fallback);
        lrclib.results.push(...extra);
        // Đủ ứng viên hoặc đã khớp đủ mọi từ khóa thì dừng (đỡ tốn yêu cầu và bớt nhiễu).
        if (extra.length >= ENOUGH_FALLBACK_RESULTS || hasStrongMatch(query, extra)) break;
      } catch (err) {
        // Ví dụ bị giới hạn tần suất (429): dừng fallback, giữ kết quả đã có.
        lrclib.error = toLyricsError(err);
        break;
      }
    }
  }

  const merged = dedupeResults(query, [...lrclib.results, ...vdb.results]);

  // Mọi nguồn đều lỗi thì mới báo lỗi.
  const failed =
    (lrclibSettled.status === "rejected" ? 1 : 0) +
    (vdbQueries.length > 0 && vdbSettled.status === "rejected" ? 1 : 0);
  if (failed === (vdbQueries.length > 0 ? 2 : 1)) {
    throw lrclib.error ?? vdb.error ?? toLyricsError(new Error("unknown"));
  }

  // Không có gì để hiển thị mà nguồn chính lại lỗi: báo lỗi thay vì "không tìm thấy".
  if (merged.length === 0 && lrclib.error) throw lrclib.error;

  return rankResults(query, merged).slice(0, MAX_RESULTS);
}

export interface GetLyricsOptions {
  /** Tên bài người dùng vừa bấm (chỉ dùng để hiển thị; nguồn sẽ kiểm tra nó là tên hợp lệ của bài). */
  title?: string;
}

export async function getLyrics(id: string, options: GetLyricsOptions = {}): Promise<Song> {
  const parsed = parseSongId(id);
  if (!parsed) {
    throw new LyricsError("LYRICS_NOT_FOUND", "ID bài hát không hợp lệ.");
  }

  return parsed.source === "lrclib"
    ? getLrclibLyrics(parsed.id)
    : getVocaDbLyrics(parsed.id, options.title);
}
