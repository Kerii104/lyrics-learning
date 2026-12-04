import type {
  Language,
  LyricsSource,
  ModelOption,
  NoteType,
  PartOfSpeech,
  ProviderId,
  StyleTag,
} from "@/lib/types";

/** Model gợi ý cho từng nhà cung cấp (ô Model vẫn cho phép nhập tên khác). */
const MODEL_OPTIONS: Record<Language, Record<ProviderId, readonly ModelOption[]>> = {
  vi: {
    gemini: [
      { value: "gemini-4-hydrogen", label: "Mặc định · chất lượng cao nhất" },
      { value: "gemini-3.8-flash", label: "Flash · nhanh, quota riêng" },
      { value: "gemini-3.5-flash-lite", label: "Flash-Lite · nhiều lượt miễn phí hơn" },
      { value: "gemini-3.1-flash-lite", label: "Flash-Lite · rẻ nhất khi trả phí" },
    ],
    openai: [
      { value: "gpt-6.2-sol", label: "Mặc định · cân bằng" },
      { value: "gpt-6.2-astra", label: "Mạnh nhất, đắt nhất" },
      { value: "gpt-6.1-terra", label: "Rẻ hơn" },
      { value: "gpt-6-luna", label: "Rẻ nhất" },
    ],
    anthropic: [
      { value: "claude-sonnet-5-5", label: "Mặc định · cân bằng" },
      { value: "claude-haiku-5-5", label: "Nhanh, rẻ" },
      { value: "claude-opus-5-5", label: "Mạnh nhất, đắt hơn" },
    ],
    "openai-compatible": [],
  },
  en: {
    gemini: [
      { value: "gemini-4-hydrogen", label: "Default · best quality" },
      { value: "gemini-3.8-flash", label: "Flash · fast, separate quota" },
      { value: "gemini-3.5-flash-lite", label: "Flash-Lite · more free requests" },
      { value: "gemini-3.1-flash-lite", label: "Flash-Lite · cheapest paid" },
    ],
    openai: [
      { value: "gpt-6.2-sol", label: "Default · balanced" },
      { value: "gpt-6.2-astra", label: "Most capable, most expensive" },
      { value: "gpt-6.1-terra", label: "Cheaper" },
      { value: "gpt-6-luna", label: "Cheapest" },
    ],
    anthropic: [
      { value: "claude-sonnet-5-5", label: "Default · balanced" },
      { value: "claude-haiku-5-5", label: "Fast, cheap" },
      { value: "claude-opus-5-5", label: "Most capable, pricier" },
    ],
    "openai-compatible": [],
  },
};

/**
 * Từ điển giao diện (Tiếng Việt mặc định + Tiếng Anh).
 * Phần giải thích/dịch nghĩa do AI sinh theo `language` gửi lên server.
 */
export const dictionaries = {
  vi: {
    header: {
      tagline: "Học tiếng Nhật qua lời bài hát",
      settings: "Cài đặt AI",
      themeToLight: "Chuyển sang giao diện sáng",
      themeToDark: "Chuyển sang giao diện tối",
      langLabel: "Ngôn ngữ giải thích",
      langVi: "Tiếng Việt",
      langEn: "English",
    },
    ai: {
      serverReady: "{provider} · {model}",
      serverMissing: "Chưa có API key",
      ownKey: "Key của bạn",
      notReadyHint:
        "Chưa cấu hình API key AI. Mở Cài đặt để nhập key của bạn (Google Gemini có gói miễn phí), hoặc thêm GEMINI_API_KEY vào biến môi trường của máy chủ.",
      openSettings: "Mở Cài đặt",
    },
    search: {
      tabWeb: "Tìm trên web",
      tabManual: "Dán thủ công",
      placeholder: "Tên bài hát, ca sĩ hoặc từ khóa…",
      button: "Tìm",
      searching: "Đang tìm…",
      results: "{n} kết quả",
      noResults: "Không tìm thấy bài nào có lời. Hãy thử từ khóa khác hoặc dán lời thủ công.",
      noResultsHint: "Mẹo: thử chỉ nhập tên bài (không cần tên ca sĩ), viết bằng kana/kanji, hoặc dán lời thủ công.",
      idle: "Nhập tên bài hát tiếng Nhật (bằng kanji, kana, romaji hoặc tiếng Anh) rồi bấm Tìm.",
      examples: "Gợi ý:",
      sourceNote:
        "Nguồn lời: LRCLIB (nhạc phổ thông) và VocaDB (Vocaloid, ca sĩ ảo) — miễn phí, không cần key. Bài hiếm chưa có lời? Hãy dán thủ công.",
      synced: "LRC",
      unknownArtist: "Không rõ ca sĩ",
      manualTitle: "Tên bài hát",
      manualArtist: "Ca sĩ",
      manualLyrics: "Lời bài hát",
      manualPlaceholder: "Dán lời bài hát tiếng Nhật vào đây, mỗi dòng một câu…",
      manualUse: "Dùng lời này",
      manualEmpty: "Hãy dán lời bài hát trước.",
      loadingLyrics: "Đang tải lời bài hát…",
    },
    lyrics: {
      tab: "Lời bài hát",
      back: "Kết quả tìm kiếm",
      lines: "{n} dòng",
      sourceLrclib: "LRCLIB",
      sourceVocaDb: "VocaDB",
      sourceManual: "Thủ công",
      selectAll: "Chọn tất cả",
      clear: "Bỏ chọn",
      selected: "Đã chọn {n} câu",
      hint: "Click để chọn · Shift + click để chọn nhiều dòng liền kề",
      analyzeLine: "Phân tích câu này",
      analyzed: "Đã có phân tích",
      collapseAnalyzed: "Thu gọn câu đã dịch",
      translatedSingle: "Đã dịch câu {n}",
      translatedRange: "Đã dịch câu {from}–{to}",
      foldOneLine: "1 dòng",
      expandRun: "Mở các câu đã dịch",
      collapseRun: "Thu gọn các câu đã dịch",
      empty: "Bài hát này không có dòng lyric nào để chọn.",
    },
    analysis: {
      title: "Phân tích",
      analyze: "Phân tích {n} câu",
      analyzeOne: "Phân tích câu này",
      analyzing: "Đang phân tích…",
      emptyTitle: "Chưa chọn câu nào",
      emptyDesc: "Chọn một hoặc nhiều dòng lyric ở bảng bên trái để xem phân tích.",
      steps: [
        "Tìm bài hát hoặc dán lời thủ công",
        "Click chọn một hay nhiều dòng lyric",
        "Bấm “Phân tích” để xem ngữ pháp, từ vựng và cấp độ JLPT",
      ],
      furigana: "Furigana",
      romaji: "Romaji",
      literal: "Sát nghĩa",
      natural: "Thoát ý",
      context: "Ngữ cảnh",
      grammar: "Ngữ pháp",
      grammarEmpty: "Không có mẫu ngữ pháp nổi bật trong câu này.",
      vocab: "Từ vựng & cách dùng",
      vocabEmpty: "Không có từ vựng nổi bật trong câu này.",
      notes: "Ghi chú lời nhạc",
      inSentence: "Trong câu",
      function: "Chức năng",
      nuance: "Sắc thái",
      example: "Ví dụ",
      dictForm: "Từ điển",
      meaning: "Nghĩa",
      note: "Lưu ý",
      openJisho: "Tra trên Jisho",
      copy: "Sao chép",
      copied: "Đã sao chép",
      copyAll: "Sao chép tất cả",
      retry: "Thử lại",
      level: "Cấp độ",
      meta: "{model} · {generated} câu do AI · {cached} câu từ bộ nhớ đệm",
      fallbackNotice: "Kết quả này do {to} phân tích (model chính {from} quá tải hoặc hết lượt vào lúc đó).",
      pending: "Câu này chưa được phân tích.",
      partial: "Một số câu chưa phân tích được. Bạn có thể bấm “Thử lại”.",
      wait: "AI đang đọc câu này… thường mất 10–40 giây.",
    },
    settings: {
      title: "Cài đặt AI",
      serverStatus: "Máy chủ",
      serverConfigured: "Đã cấu hình: {provider} · {model}",
      serverNotConfigured: "Chưa cấu hình API key trên máy chủ",
      useOwnKey: "Dùng API key của riêng bạn",
      provider: "Nhà cung cấp",
      apiKey: "API key",
      apiKeyPlaceholder: "Dán API key vào đây…",
      model: "Mô hình (tùy chọn)",
      modelPlaceholder: "Mặc định: {model}",
      modelHint: "Để trống để dùng model mặc định. Bấm vào ô để chọn gợi ý, hoặc nhập tên model khác.",
      modelOptions: MODEL_OPTIONS.vi,
      storageNote:
        "Key chỉ được lưu trong trình duyệt của bạn (localStorage) và gửi kèm mỗi yêu cầu phân tích. Máy chủ không lưu lại.",
      getKey: "Lấy key",
      test: "Kiểm tra kết nối",
      testing: "Đang kiểm tra…",
      testOk: "Kết nối thành công ({ms} ms)",
      save: "Lưu",
      cancel: "Hủy",
      close: "Đóng",
      clearKey: "Xóa key",
      saved: "Đã lưu.",
    },
    errors: {
      AI_NOT_CONFIGURED:
        "Chưa cấu hình API key AI. Mở Cài đặt để nhập key của bạn, hoặc thêm GEMINI_API_KEY vào biến môi trường của máy chủ.",
      AI_AUTH: "API key không hợp lệ hoặc không có quyền. Hãy kiểm tra lại key trong Cài đặt.",
      AI_RATE_LIMIT:
        "Nhà cung cấp AI đang giới hạn tốc độ (có thể bạn đã hết lượt miễn phí trong phút hoặc trong ngày). Hãy đợi vài phút rồi thử lại, đổi model, hoặc dùng key khác trong Cài đặt.",
      AI_MODEL_NOT_FOUND: "Không tìm thấy mô hình AI đã cấu hình. Hãy đổi tên mô hình trong Cài đặt.",
      AI_BAD_REQUEST: "Nhà cung cấp AI từ chối yêu cầu.",
      AI_TIMEOUT: "AI phản hồi quá chậm. Hãy thử lại với ít câu hơn.",
      AI_OVERLOADED:
        "Model AI đang quá tải tạm thời (nhà cung cấp từ chối yêu cầu lúc này). Ứng dụng đã thử cả các model dự phòng. Hãy đợi vài phút rồi bấm “Thử lại”.",
      AI_UPSTREAM: "Nhà cung cấp AI đang gặp sự cố. Hãy thử lại sau.",
      AI_RESPONSE: "AI trả về kết quả không hợp lệ. Hãy thử lại.",
      AI_INCOMPLETE: "AI không phân tích được một số câu.",
      LYRICS_NOT_FOUND: "Không tìm thấy lời bài hát này.",
      LYRICS_TIMEOUT: "Nguồn lời bài hát phản hồi quá chậm. Hãy thử lại.",
      LYRICS_UPSTREAM: "Không thể kết nối tới nguồn lời bài hát (LRCLIB).",
      NETWORK: "Lỗi mạng. Hãy kiểm tra kết nối rồi thử lại.",
      RATE_LIMITED: "Bạn đang gửi yêu cầu quá nhanh. Đợi vài giây rồi thử lại.",
      VALIDATION: "Dữ liệu gửi lên không hợp lệ.",
      UNKNOWN: "Đã xảy ra lỗi không mong muốn.",
    },
    levels: {
      N5: "N5",
      N4: "N4",
      N3: "N3",
      N2: "N2",
      N1: "N1",
      OUT: "Ngoài JLPT",
    },
    tags: {
      standard: "Chuẩn",
      casual: "Thân mật",
      colloquial: "Khẩu ngữ",
      formal: "Trang trọng",
      literary: "Văn chương",
      poetic: "Thơ ca",
      slang: "Slang",
      archaic: "Từ cổ",
      lyric: "Lời nhạc",
      other: "Khác",
    } satisfies Record<StyleTag, string>,
    pos: {
      noun: "Danh từ",
      verb: "Động từ",
      adjective: "Tính từ",
      adverb: "Trạng từ",
      particle: "Trợ từ",
      expression: "Cụm từ",
      idiom: "Thành ngữ",
      other: "Khác",
    } satisfies Record<PartOfSpeech, string>,
    noteTypes: {
      contraction: "Rút gọn",
      inversion: "Đảo ngữ",
      omission: "Lược bỏ",
      metaphor: "Ẩn dụ",
      wordplay: "Chơi chữ",
      poetic: "Thơ ca",
      register: "Văn phong",
      other: "Khác",
    } satisfies Record<NoteType, string>,
  },
  en: {
    header: {
      tagline: "Learn Japanese through song lyrics",
      settings: "AI settings",
      themeToLight: "Switch to light theme",
      themeToDark: "Switch to dark theme",
      langLabel: "Explanation language",
      langVi: "Tiếng Việt",
      langEn: "English",
    },
    ai: {
      serverReady: "{provider} · {model}",
      serverMissing: "No API key",
      ownKey: "Your key",
      notReadyHint:
        "No AI API key is configured. Open Settings to add your own key (Google Gemini has a free tier), or set GEMINI_API_KEY in the server environment.",
      openSettings: "Open Settings",
    },
    search: {
      tabWeb: "Search the web",
      tabManual: "Paste lyrics",
      placeholder: "Song title, artist or keyword…",
      button: "Search",
      searching: "Searching…",
      results: "{n} results",
      noResults: "No songs with lyrics found. Try another keyword or paste the lyrics manually.",
      noResultsHint: "Tip: search by song title only (no artist), try kana/kanji, or paste the lyrics manually.",
      idle: "Type a Japanese song title (kanji, kana, romaji or English) and press Search.",
      examples: "Try:",
      sourceNote:
        "Lyrics sources: LRCLIB (mainstream songs) and VocaDB (Vocaloid, virtual singers) — free, no key. Rare song missing? Paste the lyrics instead.",
      synced: "LRC",
      unknownArtist: "Unknown artist",
      manualTitle: "Song title",
      manualArtist: "Artist",
      manualLyrics: "Lyrics",
      manualPlaceholder: "Paste the Japanese lyrics here, one line per row…",
      manualUse: "Use these lyrics",
      manualEmpty: "Paste the lyrics first.",
      loadingLyrics: "Loading lyrics…",
    },
    lyrics: {
      tab: "Lyrics",
      back: "Search results",
      lines: "{n} lines",
      sourceLrclib: "LRCLIB",
      sourceVocaDb: "VocaDB",
      sourceManual: "Manual",
      selectAll: "Select all",
      clear: "Clear",
      selected: "{n} selected",
      hint: "Click to select · Shift + click to select a range",
      analyzeLine: "Analyze this line",
      analyzed: "Analysis available",
      collapseAnalyzed: "Collapse translated lines",
      translatedSingle: "Translated line {n}",
      translatedRange: "Translated lines {from}–{to}",
      foldOneLine: "1 line",
      expandRun: "Expand translated lines",
      collapseRun: "Collapse translated lines",
      empty: "This song has no selectable lyric lines.",
    },
    analysis: {
      title: "Analysis",
      analyze: "Analyze {n} lines",
      analyzeOne: "Analyze this line",
      analyzing: "Analyzing…",
      emptyTitle: "No lines selected",
      emptyDesc: "Select one or more lyric lines on the left to see the analysis.",
      steps: [
        "Search for a song or paste lyrics",
        "Click one or more lyric lines",
        "Press “Analyze” for grammar, vocabulary and JLPT level",
      ],
      furigana: "Furigana",
      romaji: "Romaji",
      literal: "Literal",
      natural: "Natural",
      context: "Context",
      grammar: "Grammar",
      grammarEmpty: "No notable grammar pattern in this line.",
      vocab: "Vocabulary & usage",
      vocabEmpty: "No notable vocabulary in this line.",
      notes: "Lyric notes",
      inSentence: "In the line",
      function: "Function",
      nuance: "Nuance",
      example: "Example",
      dictForm: "Dictionary",
      meaning: "Meaning",
      note: "Note",
      openJisho: "Look up on Jisho",
      copy: "Copy",
      copied: "Copied",
      copyAll: "Copy all",
      retry: "Retry",
      level: "Level",
      meta: "{model} · {generated} lines by AI · {cached} lines from cache",
      fallbackNotice: "This result was analyzed by {to} (the main model {from} was overloaded or out of quota at the time).",
      pending: "This line has not been analyzed yet.",
      partial: "Some lines could not be analyzed. Press “Retry”.",
      wait: "The AI is reading this line… usually 10–40 seconds.",
    },
    settings: {
      title: "AI settings",
      serverStatus: "Server",
      serverConfigured: "Configured: {provider} · {model}",
      serverNotConfigured: "No API key configured on the server",
      useOwnKey: "Use your own API key",
      provider: "Provider",
      apiKey: "API key",
      apiKeyPlaceholder: "Paste your API key…",
      model: "Model (optional)",
      modelPlaceholder: "Default: {model}",
      modelHint: "Leave empty to use the default model. Click the field to pick a suggestion, or type another model name.",
      modelOptions: MODEL_OPTIONS.en,
      storageNote:
        "The key is stored only in your browser (localStorage) and sent with every analysis request. The server never stores it.",
      getKey: "Get a key",
      test: "Test connection",
      testing: "Testing…",
      testOk: "Connection OK ({ms} ms)",
      save: "Save",
      cancel: "Cancel",
      close: "Close",
      clearKey: "Remove key",
      saved: "Saved.",
    },
    errors: {
      AI_NOT_CONFIGURED:
        "No AI API key is configured. Open Settings to add your own key, or set GEMINI_API_KEY in the server environment.",
      AI_AUTH: "The API key is invalid or not authorized. Check it in Settings.",
      AI_RATE_LIMIT:
        "The AI provider is rate limiting requests (you may have used up the free-tier allowance for this minute or day). Wait a few minutes and retry, switch models, or use another key in Settings.",
      AI_MODEL_NOT_FOUND: "The configured AI model was not found. Change the model name in Settings.",
      AI_BAD_REQUEST: "The AI provider rejected the request.",
      AI_TIMEOUT: "The AI took too long to respond. Try again with fewer lines.",
      AI_OVERLOADED:
        "The AI model is temporarily overloaded (the provider is rejecting requests right now). The app already tried its fallback models. Wait a few minutes and press “Retry”.",
      AI_UPSTREAM: "The AI provider is having issues. Try again later.",
      AI_RESPONSE: "The AI returned an invalid result. Please retry.",
      AI_INCOMPLETE: "The AI could not analyze some lines.",
      LYRICS_NOT_FOUND: "Lyrics for this song were not found.",
      LYRICS_TIMEOUT: "The lyrics source took too long to respond. Please retry.",
      LYRICS_UPSTREAM: "Could not reach the lyrics source (LRCLIB).",
      NETWORK: "Network error. Check your connection and retry.",
      RATE_LIMITED: "You are sending requests too quickly. Wait a few seconds.",
      VALIDATION: "The request payload is invalid.",
      UNKNOWN: "An unexpected error occurred.",
    },
    levels: {
      N5: "N5",
      N4: "N4",
      N3: "N3",
      N2: "N2",
      N1: "N1",
      OUT: "Outside JLPT",
    },
    tags: {
      standard: "Standard",
      casual: "Casual",
      colloquial: "Colloquial",
      formal: "Formal",
      literary: "Literary",
      poetic: "Poetic",
      slang: "Slang",
      archaic: "Archaic",
      lyric: "Lyric",
      other: "Other",
    } satisfies Record<StyleTag, string>,
    pos: {
      noun: "Noun",
      verb: "Verb",
      adjective: "Adjective",
      adverb: "Adverb",
      particle: "Particle",
      expression: "Expression",
      idiom: "Idiom",
      other: "Other",
    } satisfies Record<PartOfSpeech, string>,
    noteTypes: {
      contraction: "Contraction",
      inversion: "Inversion",
      omission: "Omission",
      metaphor: "Metaphor",
      wordplay: "Wordplay",
      poetic: "Poetic",
      register: "Register",
      other: "Other",
    } satisfies Record<NoteType, string>,
  },
} as const;

/** Nới kiểu literal của từ điển Tiếng Việt thành `string` để dùng chung cho cả hai ngôn ngữ. */
type Widen<T> = T extends string
  ? string
  : T extends readonly string[]
    ? readonly string[]
    : { [K in keyof T]: Widen<T[K]> };

export type Dict = Widen<(typeof dictionaries)["vi"]>;

export function getDictionary(language: Language): Dict {
  return dictionaries[language];
}

/** Thay thế placeholder dạng {name}. */
/** Tên nguồn lời bài hát hiển thị trên giao diện. */
export function sourceLabel(dict: Dict, source: LyricsSource): string {
  switch (source) {
    case "lrclib":
      return dict.lyrics.sourceLrclib;
    case "vocadb":
      return dict.lyrics.sourceVocaDb;
    default:
      return dict.lyrics.sourceManual;
  }
}

export function format(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

const ERROR_CODES = Object.keys(dictionaries.vi.errors) as (keyof Dict["errors"])[];

export function translateError(language: Language, code: string | undefined, fallback?: string): string {
  const dict = getDictionary(language);
  if (code && (ERROR_CODES as string[]).includes(code)) {
    return dict.errors[code as keyof Dict["errors"]];
  }
  return fallback || dict.errors.UNKNOWN;
}
