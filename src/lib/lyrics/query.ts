import type { LyricsSearchResult, LyricsSource } from "@/lib/types";

/**
 * Các hàm thuần (không gọi mạng) để tách truy vấn, chấm điểm và gộp kết quả từ nhiều nguồn.
 */

/** Ký tự tiếng Nhật: hiragana, katakana, kanji (CJK), kana nhỏ, dấu lặp. */
const HAS_JP_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
const PUNCTUATION_RE =
  /[\s\-–—_()（）【】[\]「」『』〈〉《》・,、.。!！?？'"“”‘’~～:：;；/\\&＆+＋*＊@＠#＃%％^＾|<>＜＞]+/g;

/** Chuẩn hóa để so khớp: NFKC, chữ thường, bỏ khoảng trắng và dấu câu. */
export function normalizeForMatch(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(PUNCTUATION_RE, "");
}

export function tokenizeQuery(query: string): string[] {
  return query
    .normalize("NFKC")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function matchTokens(query: string): string[] {
  return tokenizeQuery(query).map(normalizeForMatch).filter(Boolean);
}

/**
 * Danh sách truy vấn cho LRCLIB: truy vấn gốc, rồi các truy vấn "khoan dung" hơn.
 * LRCLIB chỉ tìm theo chuỗi liền nên "Eve インフェルノ" có thể không ra, trong khi "インフェルノ" thì ra.
 * Thứ tự ưu tiên: phần tiếng Nhật → phần chữ Latinh → từ cuối → từ đầu.
 */
export function buildLrclibQueries(query: string): string[] {
  const full = query.trim();
  const queries = [full];
  const tokens = tokenizeQuery(full);
  if (tokens.length < 2) return queries;

  const add = (candidate: string) => {
    const value = candidate.trim();
    if (value.length >= 2 && !queries.includes(value)) queries.push(value);
  };

  const japanese = tokens.filter((token) => HAS_JP_RE.test(token));
  const latin = tokens.filter((token) => !HAS_JP_RE.test(token));
  add(japanese.join(" "));
  add(latin.join(" "));
  add(tokens[tokens.length - 1]);
  add(tokens[0]);

  return queries.slice(0, 4);
}

/**
 * Các truy vấn cho VocaDB (tối đa 2, thử lần lượt và dừng khi đã khớp đủ mọi từ khóa).
 * API của VocaDB chỉ khớp được tên bài, không ghép "ca sĩ + tên bài", nên:
 *  - có đúng một từ tiếng Nhật: thử từ đó (thường là tên bài), rồi phần chữ Latinh;
 *  - còn lại: thử nguyên truy vấn (tên bài nhiều từ, ví dụ "SHIAWASE FOR YOU!"), rồi từ cuối.
 */
export function buildVocaDbQueries(query: string): string[] {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const japanese = tokens.filter((token) => HAS_JP_RE.test(token));
  const latin = tokens.filter((token) => !HAS_JP_RE.test(token));
  const candidates: string[] = [];
  const add = (value: string) => {
    if (value.length >= 2 && !candidates.includes(value)) candidates.push(value);
  };

  if (japanese.length === 1) {
    add(japanese[0]);
    add(latin.join(" "));
  } else {
    add(tokens.join(" "));
    add(japanese.length > 1 ? japanese[japanese.length - 1] : tokens[tokens.length - 1]);
  }

  return candidates.slice(0, 2);
}

/** Điểm khớp của một tên bài với truy vấn: số từ khóa có trong tên, cộng điểm nếu trùng hẳn. */
export function scoreName(query: string, name: string): number {
  const nameN = normalizeForMatch(name);
  if (!nameN) return 0;
  const tokens = matchTokens(query);
  let matched = 0;
  for (const token of tokens) {
    if (nameN.includes(token)) matched += 1;
  }
  return matched + (nameN === normalizeForMatch(query) ? 0.5 : 0);
}

interface MatchInfo {
  /** Số từ khóa xuất hiện ở tên bài, ca sĩ hoặc các tên khác của bài. */
  matched: number;
  /** Số từ khóa xuất hiện ở tên bài đang hiển thị. */
  inTitle: number;
  /** Mọi từ khóa đều xuất hiện. */
  all: boolean;
}

function matchInfo(tokens: string[], result: LyricsSearchResult): MatchInfo {
  const titleN = normalizeForMatch(result.title);
  const haystack = `${titleN}␟${normalizeForMatch(result.artist)}␟${normalizeForMatch(result.matchText ?? "")}`;
  let matched = 0;
  let inTitle = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) matched += 1;
    if (titleN.includes(token)) inTitle += 1;
  }
  return { matched, inTitle, all: tokens.length > 0 && matched === tokens.length };
}

/** Có kết quả nào chứa đủ mọi từ khóa (tên bài + ca sĩ + các tên khác) không? */
export function hasStrongMatch(query: string, results: LyricsSearchResult[]): boolean {
  const tokens = matchTokens(query);
  if (tokens.length === 0) return false;
  return results.some((result) => matchInfo(tokens, result).all);
}

const SOURCE_ORDER: Record<LyricsSource, number> = { lrclib: 0, vocadb: 1, manual: 2 };

/** Sắp xếp theo mức khớp với truy vấn; giữ nguyên thứ tự của nguồn khi điểm bằng nhau. */
export function rankResults(query: string, results: LyricsSearchResult[]): LyricsSearchResult[] {
  const tokens = matchTokens(query);
  const queryN = normalizeForMatch(query);

  const scored = results.map((result, index) => {
    const info = matchInfo(tokens, result);
    const exact = normalizeForMatch(result.title) === queryN;
    const score =
      tokens.length === 0
        ? 0
        : (info.all ? 100 : 0) +
          (info.inTitle === tokens.length ? 40 : 0) +
          (exact ? 20 : 0) +
          (10 * info.matched) / tokens.length;
    return { result, index, score };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      SOURCE_ORDER[a.result.source] - SOURCE_ORDER[b.result.source] ||
      a.index - b.index,
  );
  return scored.map((item) => item.result);
}

/**
 * Loại trùng theo id và theo "tên bài + ca sĩ". Kết quả của LRCLIB phải được đưa vào trước:
 * nếu LRCLIB đã có bài cùng tên khớp mạnh với truy vấn thì bỏ bản trùng của nguồn khác
 * (cùng bài nhưng khác cách viết ca sĩ, ví dụ "黒うさP feat. 初音ミク" và "Kurousa-P").
 */
export function dedupeResults(query: string, results: LyricsSearchResult[]): LyricsSearchResult[] {
  const tokens = matchTokens(query);
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  /** Tên bài đã chuẩn hóa của các kết quả LRCLIB → có khớp mạnh không. */
  const lrclibTitles = new Map<string, boolean>();
  const kept: LyricsSearchResult[] = [];

  for (const result of results) {
    if (seenIds.has(result.id)) continue;
    seenIds.add(result.id);

    const titleN = normalizeForMatch(result.title);
    const key = `${titleN}␟${normalizeForMatch(result.artist)}`;
    if (seenKeys.has(key)) continue;

    if (result.source !== "lrclib" && lrclibTitles.get(titleN)) continue;

    seenKeys.add(key);
    if (result.source === "lrclib") {
      const strong = matchInfo(tokens, result).all;
      lrclibTitles.set(titleN, (lrclibTitles.get(titleN) ?? false) || strong);
    }
    kept.push(result);
  }

  return kept;
}

export interface ParsedSongId {
  source: "lrclib" | "vocadb";
  id: number;
}

export const lrclibSongId = (id: number): string => `lrclib:${id}`;
export const vocaDbSongId = (id: number): string => `vocadb:${id}`;

/** Tách id có tiền tố nguồn; trả về null nếu không hợp lệ (không chấp nhận ký tự lạ). */
export function parseSongId(value: string): ParsedSongId | null {
  const trimmed = value.trim();

  const numeric = trimmed.match(/^(lrclib|vocadb):(\d{1,15})$/);
  if (numeric) {
    const id = Number(numeric[2]);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    return { source: numeric[1] as "lrclib" | "vocadb", id };
  }

  return null;
}
