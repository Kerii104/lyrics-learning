import { AiError } from "@/lib/ai/providers";
import { LineAnalysisSchema } from "@/lib/ai/schema";
import type { FuriganaSegment, GrammarPoint, JlptLevel, LineAnalysis, VocabItem } from "@/lib/types";

/**
 * Chuẩn hóa & kiểm tra kết quả AI trước khi trả về cho người dùng.
 *
 * Mục tiêu: không để "cấu trúc ngữ pháp bịa" lọt xuống giao diện.
 *  - Mọi mẫu ngữ pháp / từ vựng phải trích được nguyên văn từ câu gốc (`surface`).
 *  - Furigana phải khớp từng ký tự với câu gốc; nếu lệch thì tự căn lại hoặc bỏ.
 *  - Trường kana chỉ được chứa kana.
 */

const KANJI_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF々〆〇]/;
const KANA_READING_RE = /^[\u3040-\u309F\u30A0-\u30FF\uFF66-\uFF9Fー\s]+$/;
const KANA_LINE_RE =
  /^[\u3040-\u309F\u30A0-\u30FF\uFF66-\uFF9F\u3000\s、。！？「」『』〈〉《》・…‥〜～ー－\-–—,.!?"'“”‘’()（）♪♫♬:：;；]+$/;

/** Gốc kanji đứng đầu một từ (phần không đổi khi chia động từ/tính từ). */
const KANJI_PREFIX_RE = /^[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF々〆〇]+/;

const MAX_GRAMMAR = 6;
const MAX_VOCAB = 12;
const MAX_NOTES = 6;

/** Bỏ khoảng trắng, chuẩn hóa Unicode để so khớp "có xuất hiện trong câu hay không". */
export function normalizeForMatch(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

/** `surface` có thực sự nằm trong câu gốc không? */
export function isGrounded(surface: string, line: string): boolean {
  const needle = normalizeForMatch(surface);
  return needle.length > 0 && normalizeForMatch(line).includes(needle);
}

/** Tách JSON khỏi markdown fence nếu mô hình lỡ bọc trong ```json. */
export function parseModelJson(raw: string): unknown {
  const text = raw.trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1] : text;
  try {
    return JSON.parse(candidate);
  } catch {
    // Một số mô hình thêm lời dẫn trước/sau JSON: cắt từ "{" đầu tới "}" cuối.
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        // rơi xuống lỗi bên dưới
      }
    }
  }
  throw new AiError("AI_RESPONSE", "Mô hình AI trả về dữ liệu không phải JSON hợp lệ.", {
    detail: raw.slice(0, 300),
  });
}

/**
 * Làm sạch một trường văn bản do mô hình sinh ra: bỏ tiền tố đánh số dòng mà mô hình đôi khi
 * bắt chước từ định dạng lời bài hát trong prompt ("3 | ..."), rồi gộp xuống dòng và dấu đầu
 * dòng thành một khoảng trắng.
 */
export function cleanText(value: string): string {
  return value
    .replace(/^\s*\d+\s*[|｜]\s*/, "")
    .replace(/\n\s*\d+\s*[|｜]\s*/g, "\n")
    .replace(/\s*\n+\s*(?:[-–—・*•]\s*)?/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

const JAPANESE_RE = /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/;
const LATIN_RE = /[A-Za-z]/;
const PAREN_RE = /[（(]/;

/**
 * Chuẩn hóa câu ví dụ về dạng "日本語 (bản dịch)". Trả về chuỗi rỗng nếu phần tiếng Nhật
 * không đạt: không có kana/kanji, hoặc lẫn chữ Latin (ví dụ lỗi sinh từ mô hình "行atきゃ").
 * Khi mô hình viết bản dịch ngay sau câu mà không đặt trong ngoặc, ta tự thêm ngoặc.
 */
function cleanExample(value: string): string {
  const text = cleanText(value);
  if (!text) return "";

  const paren = text.search(PAREN_RE);
  if (paren !== -1) {
    const japanese = text.slice(0, paren).trim();
    if (!JAPANESE_RE.test(japanese) || LATIN_RE.test(japanese)) return "";
    const translation = text
      .slice(paren + 1)
      .replace(/\s*[）)]\s*$/, "")
      .trim();
    return translation ? `${japanese} (${translation})` : japanese;
  }

  const latin = text.search(LATIN_RE);
  if (latin === -1) return JAPANESE_RE.test(text) ? text : "";
  // Bản dịch chỉ được bắt đầu sau khoảng trắng/dấu câu; chữ Latin dính liền kana/kanji là lỗi.
  const japanese = text.slice(0, latin).trim();
  if (!japanese || !JAPANESE_RE.test(japanese) || JAPANESE_RE.test(text.slice(latin - 1, latin + 1))) return "";
  return `${japanese} (${text.slice(latin).trim()})`;
}

/** Thứ tự khó dần của các cấp JLPT (OUT không nằm trong thứ tự này). */
const LEVEL_ORDER: readonly JlptLevel[] = ["N5", "N4", "N3", "N2", "N1"];

/**
 * Cấp độ tổng thể của câu = cấp cao nhất trong các mục ngữ pháp và từ vựng còn lại sau khi
 * lọc. Nếu mô hình tự cho cấp thấp hơn mục khó nhất của chính nó thì lấy theo mục khó nhất.
 */
function overallLevel(level: JlptLevel, items: { level: JlptLevel }[]): JlptLevel {
  if (level === "OUT") return level;
  let index = LEVEL_ORDER.indexOf(level);
  for (const item of items) {
    const itemIndex = LEVEL_ORDER.indexOf(item.level);
    if (itemIndex > index) index = itemIndex;
  }
  return LEVEL_ORDER[index];
}

/** Bỏ ký hiệu ～/〜/… quanh `surface` (mẫu ngữ pháp thường được viết kèm ～). */
function stripPatternMarkers(value: string): string {
  return value.replace(/^[～〜~…・\s]+|[～〜~…・\s]+$/g, "").trim();
}

/**
 * Từ vựng đôi khi được mô hình trích ở dạng từ điển thay vì dạng xuất hiện trong câu.
 * Chấp nhận nếu `surface`, `dictionaryForm` hoặc gốc kanji đứng đầu của dạng từ điển
 * có mặt trong câu; khi đó `surface` được đổi sang phần thực sự tìm thấy.
 */
function groundVocab(surface: string, dictionaryForm: string, line: string): string | null {
  if (isGrounded(surface, line)) return surface;
  if (isGrounded(dictionaryForm, line)) return dictionaryForm;
  const stem = dictionaryForm.match(KANJI_PREFIX_RE)?.[0] ?? "";
  if (stem && isGrounded(stem, line)) return stem;
  return null;
}

function cleanReading(base: string, reading: string): string {
  const trimmed = reading.trim();
  if (!KANJI_RE.test(base)) return "";
  if (!trimmed || !KANA_READING_RE.test(trimmed)) return "";
  return trimmed;
}

/**
 * Căn các đoạn furigana với câu gốc. Nếu mô hình trả về đoạn không khớp, ta ghép
 * phần văn bản bị bỏ sót thành đoạn không có cách đọc để không bao giờ hiển thị sai.
 */
export function alignFurigana(
  segments: { base: string; reading: string }[],
  line: string,
): FuriganaSegment[] {
  const out: FuriganaSegment[] = [];
  let pos = 0;

  for (const segment of segments) {
    const base = segment.base;
    if (!base || pos >= line.length) continue;

    const at = line.startsWith(base, pos) ? pos : line.indexOf(base, pos);
    if (at === -1) continue;
    if (at > pos) out.push({ base: line.slice(pos, at), reading: "" });
    out.push({ base, reading: cleanReading(base, segment.reading) });
    pos = at + base.length;
  }
  if (pos < line.length) out.push({ base: line.slice(pos), reading: "" });

  // Gộp các đoạn không có cách đọc liền nhau.
  const merged: FuriganaSegment[] = [];
  for (const segment of out) {
    const last = merged[merged.length - 1];
    if (last && !last.reading && !segment.reading) last.base += segment.base;
    else merged.push({ ...segment });
  }
  return merged;
}

function dedupe<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function cleanGrammar(items: GrammarPoint[], line: string): GrammarPoint[] {
  return dedupe(
    items
      .map((g) => ({ ...g, surface: stripPatternMarkers(g.surface) }))
      .filter((g) => g.pattern.trim() && g.meaning.trim() && isGrounded(g.surface, line))
      .map((g) => ({
        ...g,
        pattern: cleanText(g.pattern),
        levelNote: cleanText(g.levelNote),
        meaning: cleanText(g.meaning),
        nuance: cleanText(g.nuance),
        example: cleanExample(g.example),
      })),
    (g) => `${g.pattern}|${normalizeForMatch(g.surface)}`,
  ).slice(0, MAX_GRAMMAR);
}

function cleanVocab(items: VocabItem[], line: string): VocabItem[] {
  return dedupe(
    items
      .map((v) => {
        const surface = v.surface.trim();
        const dictionaryForm = v.dictionaryForm.trim();
        const grounded = surface && dictionaryForm ? groundVocab(surface, dictionaryForm, line) : null;
        return grounded
          ? {
              ...v,
              surface: grounded,
              dictionaryForm,
              reading: cleanText(v.reading),
              meaning: cleanText(v.meaning),
              levelNote: cleanText(v.levelNote),
              note: cleanText(v.note),
            }
          : null;
      })
      .filter((v): v is VocabItem => v !== null && v.meaning.length > 0),
    (v) => `${normalizeForMatch(v.surface)}|${v.dictionaryForm}`,
  ).slice(0, MAX_VOCAB);
}

/** Chuẩn hóa một dòng phân tích; trả về null nếu dữ liệu không đúng schema. */
export function sanitizeLineAnalysis(raw: unknown, line: string): LineAnalysis | null {
  const parsed = LineAnalysisSchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;

  const grammar = cleanGrammar(data.grammar, line);
  const vocab = cleanVocab(data.vocab, line);

  return {
    original: line,
    furigana: alignFurigana(data.furigana, line),
    kana: KANA_LINE_RE.test(data.kana.trim()) ? data.kana.trim() : "",
    romaji: cleanText(data.romaji),
    literal: cleanText(data.literal),
    natural: cleanText(data.natural),
    contextNote: cleanText(data.contextNote),
    level: overallLevel(data.level, [...grammar, ...vocab]),
    grammar,
    vocab,
    notes: data.notes
      .map((n) => ({ type: n.type, text: cleanText(n.text) }))
      .filter((n) => n.text.length > 0)
      .slice(0, MAX_NOTES),
  };
}
