/**
 * Kiểu dữ liệu dùng chung cho cả client và server.
 */

export type Language = "vi" | "en";

/** Cấp độ JLPT. "OUT" = ngoài chuẩn JLPT (khẩu ngữ, slang, thơ ca, từ cổ…). */
export const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1", "OUT"] as const;
export type JlptLevel = (typeof JLPT_LEVELS)[number];

/** Nhãn sắc thái/văn phong. */
export const STYLE_TAGS = [
  "standard",
  "casual",
  "colloquial",
  "formal",
  "literary",
  "poetic",
  "slang",
  "archaic",
  "lyric",
  "other",
] as const;
export type StyleTag = (typeof STYLE_TAGS)[number];

export const PARTS_OF_SPEECH = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "particle",
  "expression",
  "idiom",
  "other",
] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

/** Hiện tượng đặc trưng trong lời nhạc. */
export const NOTE_TYPES = [
  "contraction",
  "inversion",
  "omission",
  "metaphor",
  "wordplay",
  "poetic",
  "register",
  "other",
] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export interface FuriganaSegment {
  /** Mảnh văn bản trích nguyên văn từ câu gốc. */
  base: string;
  /** Cách đọc kana của phần kanji trong `base`; rỗng nếu không có kanji. */
  reading: string;
}

export interface GrammarPoint {
  /** Mẫu ngữ pháp ở dạng chuẩn, ví dụ "～てしまう". */
  pattern: string;
  /** Trích nguyên văn từ câu gốc (đúng dạng chia động từ). */
  surface: string;
  level: JlptLevel;
  levelNote: string;
  tags: StyleTag[];
  /** Chức năng/ý nghĩa. */
  meaning: string;
  /** Sắc thái biểu cảm, khác biệt với mẫu tương tự. */
  nuance: string;
  /** Ví dụ tiếng Nhật + bản dịch. */
  example: string;
}

export interface VocabItem {
  surface: string;
  dictionaryForm: string;
  reading: string;
  pos: PartOfSpeech;
  meaning: string;
  level: JlptLevel;
  levelNote: string;
  note: string;
}

export interface LyricNote {
  type: NoteType;
  text: string;
}

export interface LineAnalysis {
  original: string;
  furigana: FuriganaSegment[];
  kana: string;
  romaji: string;
  /** Dịch sát nghĩa. */
  literal: string;
  /** Dịch thoát ý tự nhiên. */
  natural: string;
  contextNote: string;
  level: JlptLevel;
  grammar: GrammarPoint[];
  vocab: VocabItem[];
  notes: LyricNote[];
}

/* ---------- Lời bài hát ---------- */

export type LyricItem =
  | { type: "line"; text: string }
  | { type: "section"; text: string }
  | { type: "credit"; text: string };

/** Nguồn lời bài hát. "manual" = người dùng tự dán. */
export type LyricsSource = "lrclib" | "vocadb" | "manual";

export interface Song {
  /**
   * id có tiền tố nguồn: "lrclib:35085038", "vocadb:8394".
   * null nếu người dùng dán thủ công.
   */
  id: string | null;
  title: string;
  artist: string;
  album?: string;
  duration?: number | null;
  source: LyricsSource;
  /** Trang gốc của bài hát trên nguồn (để ghi nguồn); có thể không có. */
  url?: string;
  items: LyricItem[];
}

export interface LyricsSearchResult {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number | null;
  synced: boolean;
  source: LyricsSource;
  /** Các tên khác của bài (romaji, kana, tiếng Anh…), chỉ dùng để so khớp khi xếp hạng. */
  matchText?: string;
}

/* ---------- AI ---------- */

export const PROVIDER_IDS = ["gemini", "openai", "anthropic", "openai-compatible"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** Một model gợi ý trong hộp thoại Cài đặt AI. */
export interface ModelOption {
  value: string;
  label: string;
}

export interface AiStatus {
  /** Máy chủ đã có API key chưa. */
  configured: boolean;
  provider: ProviderId | null;
  model: string | null;
  defaults: { id: ProviderId; label: string; defaultModel: string; byok: boolean }[];
}

export interface AnalyzeRequest {
  song: { title: string; artist: string };
  /** Toàn bộ các dòng lyric (chỉ những dòng chọn được). */
  lines: string[];
  /** Chỉ số (0-based) của các dòng cần phân tích. */
  targets: number[];
  language: Language;
}

export interface AnalyzeMeta {
  provider: ProviderId;
  model: string;
  /** Có giá trị khi model chính gặp sự cố và ứng dụng phải dùng model dự phòng. */
  fallbackFrom?: string;
  cached: number;
  generated: number;
  durationMs: number;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface AnalyzeResponse {
  results: Record<string, LineAnalysis>;
  meta: AnalyzeMeta;
  /** Có lỗi một phần (ví dụ AI lỗi sau khi đã trả về các dòng từ bộ nhớ đệm). */
  error?: { code: string; message: string };
}

export interface ApiErrorBody {
  error: { code: string; message: string; detail?: string };
}

/** Một dòng đang được chọn, kèm trạng thái phân tích của nó (dữ liệu cho bảng phân tích). */
export interface AnalysisEntry {
  index: number;
  text: string;
  analysis?: LineAnalysis;
  loading: boolean;
  errorCode?: string;
}
