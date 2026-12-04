import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";

import { analyzeLines } from "../src/lib/ai/analyze";
import { buildLineCacheKey, cacheSet, clearMemoryCache, hashLyrics } from "../src/lib/ai/cache";
import { resolveAiConfig } from "../src/lib/ai/config";
import {
  alignFurigana,
  isGrounded,
  parseModelJson,
  sanitizeLineAnalysis,
} from "../src/lib/ai/normalize";
import { buildUserMessage } from "../src/lib/ai/prompt";
import { AiError, geminiThinkingLevel, type AiConfig } from "../src/lib/ai/providers";
import { ANALYSIS_JSON_SCHEMA, AnalysisResponseSchema } from "../src/lib/ai/schema";

/* ---------- Schema ---------- */

type JsonSchema = Record<string, unknown>;

function sampleFromSchema(schema: JsonSchema): unknown {
  if (Array.isArray(schema.enum)) return schema.enum[0];
  switch (schema.type) {
    case "object": {
      const properties = schema.properties as Record<string, JsonSchema>;
      const required = schema.required as string[];
      const object: Record<string, unknown> = {};
      for (const key of required) object[key] = sampleFromSchema(properties[key]);
      return object;
    }
    case "array":
      return [sampleFromSchema(schema.items as JsonSchema)];
    case "integer":
    case "number":
      return 0;
    case "boolean":
      return true;
    default:
      return "x";
  }
}

function assertStrictObjects(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(assertStrictObjects);
    return;
  }
  if (!node || typeof node !== "object") return;
  const schema = node as JsonSchema;
  if (schema.type === "object") {
    assert.equal(schema.additionalProperties, false, "mọi object phải có additionalProperties: false");
    const properties = (schema.properties ?? {}) as Record<string, unknown>;
    const required = (schema.required ?? []) as string[];
    assert.deepEqual([...required].sort(), Object.keys(properties).sort(), "mọi property phải nằm trong required");
  }
  for (const value of Object.values(schema)) assertStrictObjects(value);
}

test("JSON Schema gửi cho AI tương thích chế độ strict và khớp với Zod", () => {
  assertStrictObjects(ANALYSIS_JSON_SCHEMA);
  const lines = ANALYSIS_JSON_SCHEMA.properties as Record<string, JsonSchema>;
  const sample = { lines: [sampleFromSchema(lines.lines.items as JsonSchema)] };
  assert.doesNotThrow(() => AnalysisResponseSchema.parse(sample));
});

/* ---------- Chuẩn hóa ---------- */

test("isGrounded chấp nhận khác biệt khoảng trắng/Unicode, từ chối nội dung bịa", () => {
  assert.equal(isGrounded("君の名は", "君の名は。"), true);
  assert.equal(isGrounded("Lemon", "Lemon"), true);
  assert.equal(isGrounded("～てしまう", "忘れてしまった"), false);
  assert.equal(isGrounded("", "何か"), false);
});

test("alignFurigana giữ nguyên câu gốc khi mô hình trả về đoạn lệch", () => {
  const perfect = alignFurigana(
    [
      { base: "君", reading: "きみ" },
      { base: "の名は。", reading: "" },
    ],
    "君の名は。",
  );
  assert.deepEqual(perfect, [
    { base: "君", reading: "きみ" },
    { base: "の名は。", reading: "" },
  ]);

  // Đoạn bị thiếu dấu câu và đoạn không tồn tại → vẫn ghép đủ, không hiển thị sai.
  const broken = alignFurigana(
    [
      { base: "君", reading: "きみ" },
      { base: "の名は", reading: "な" },
      { base: "存在しない", reading: "そんざい" },
    ],
    "君の名は。",
  );
  assert.equal(broken.map((s) => s.base).join(""), "君の名は。");
  assert.equal(broken[1].reading, "な");
  assert.equal(broken[2].reading, "");
});

test("alignFurigana bỏ cách đọc không phải kana hoặc của đoạn không có kanji", () => {
  const segments = alignFurigana(
    [
      { base: "まだ", reading: "まだ" },
      { base: "見ぬ", reading: "みぬ" },
    ],
    "まだ見ぬ",
  );
  assert.deepEqual(segments, [
    { base: "まだ", reading: "" },
    { base: "見ぬ", reading: "みぬ" },
  ]);
});

const baseAnalysis = {
  index: 1,
  original: "忘れてしまった",
  furigana: [
    { base: "忘", reading: "わす" },
    { base: "れてしまった", reading: "" },
  ],
  kana: "わすれてしまった",
  romaji: "wasurete shimatta",
  literal: "đã quên mất rồi",
  natural: "Mình lỡ quên mất rồi.",
  contextNote: "",
  level: "N4",
  grammar: [
    {
      pattern: "～てしまう",
      surface: "てしまった",
      level: "N4",
      levelNote: "",
      tags: ["casual"],
      meaning: "hoàn thành trọn vẹn",
      nuance: "kèm sắc thái tiếc nuối",
      example: "財布を忘れてしまった。",
    },
    {
      pattern: "～ば～ほど",
      surface: "ればするほど",
      level: "N3",
      levelNote: "",
      tags: ["standard"],
      meaning: "càng… càng…",
      nuance: "",
      example: "",
    },
  ],
  vocab: [
    {
      surface: "忘れる",
      dictionaryForm: "忘れる",
      reading: "わすれる",
      pos: "verb",
      meaning: "quên",
      level: "N4",
      levelNote: "",
      note: "",
    },
    {
      surface: "空",
      dictionaryForm: "空",
      reading: "そら",
      pos: "noun",
      meaning: "bầu trời",
      level: "N5",
      levelNote: "",
      note: "",
    },
  ],
  notes: [{ type: "contraction", text: "thường rút gọn thành ちゃう" }],
};

test("sanitizeLineAnalysis loại bỏ mục không trích được từ câu gốc", () => {
  const result = sanitizeLineAnalysis(baseAnalysis, "忘れてしまった");
  assert.ok(result);
  assert.equal(result.original, "忘れてしまった");
  assert.deepEqual(
    result.grammar.map((g) => g.pattern),
    ["～てしまう"],
    "mẫu '～ば～ほど' không xuất hiện trong câu nên phải bị loại",
  );
  assert.deepEqual(
    result.vocab.map((v) => v.surface),
    ["忘"],
    "từ '忘れる' được trích ở dạng từ điển nên surface đổi sang gốc kanji có trong câu; '空' phải bị loại",
  );
  assert.equal(result.notes.length, 1);
});

test("sanitizeLineAnalysis từ chối dữ liệu sai schema và kana không hợp lệ", () => {
  assert.equal(sanitizeLineAnalysis({ ...baseAnalysis, level: "N0" }, "忘れてしまった"), null);
  const result = sanitizeLineAnalysis({ ...baseAnalysis, kana: "忘れる" }, "忘れてしまった");
  assert.equal(result?.kana, "");
});

test("sanitizeLineAnalysis làm sạch định dạng ví dụ và nâng cấp độ theo mục khó nhất", () => {
  const result = sanitizeLineAnalysis(
    {
      ...baseAnalysis,
      level: "N4",
      grammar: [{ ...baseAnalysis.grammar[0], example: "1 | 財布を忘れてしまった。\n- Mình lỡ quên ví rồi." }],
      vocab: [
        baseAnalysis.vocab[0],
        {
          surface: "しまった",
          dictionaryForm: "しまう",
          reading: "しまう",
          pos: "verb",
          meaning: "mất, hết",
          level: "N3",
          levelNote: "",
          note: "",
        },
      ],
    },
    "忘れてしまった",
  );
  assert.ok(result);
  assert.equal(result.grammar[0].example, "財布を忘れてしまった。 (Mình lỡ quên ví rồi.)");

  // Ví dụ bị lỗi sinh từ mô hình (lẫn chữ Latin vào câu tiếng Nhật) thì bỏ trống.
  const broken = sanitizeLineAnalysis(
    { ...baseAnalysis, grammar: [{ ...baseAnalysis.grammar[0], example: "行atきゃダメだよ。 (Không đi là không được đâu.)" }] },
    "忘れてしまった",
  );
  assert.equal(broken?.grammar[0].example, "");
  const plain = sanitizeLineAnalysis(
    { ...baseAnalysis, grammar: [{ ...baseAnalysis.grammar[0], example: "間に合ってよかった。 (Thật may là đã kịp giờ.)" }] },
    "忘れてしまった",
  );
  assert.equal(plain?.grammar[0].example, "間に合ってよかった。 (Thật may là đã kịp giờ.)");
  assert.equal(result.level, "N3", "cấp của câu phải bằng cấp cao nhất trong các mục còn lại");
  assert.equal(sanitizeLineAnalysis({ ...baseAnalysis, level: "OUT" }, "忘れてしまった")?.level, "OUT");
});

test("parseModelJson bóc JSON khỏi markdown fence và lời dẫn", () => {
  assert.deepEqual(parseModelJson('```json\n{"lines":[]}\n```'), { lines: [] });
  assert.deepEqual(parseModelJson('Đây là kết quả: {"lines":[]} (hết)'), { lines: [] });
  assert.throws(() => parseModelJson("không phải json"), (err) => err instanceof AiError && err.code === "AI_RESPONSE");
});

/* ---------- Prompt ---------- */

test("buildUserMessage đánh dấu đúng các dòng cần phân tích", () => {
  const message = buildUserMessage({
    title: "Lemon",
    artist: "米津玄師",
    lines: ["夢ならば", "どれほどよかったでしょう", "未だにあなたのことを夢にみます"],
    targets: [1],
    language: "vi",
  });
  assert.match(message, /Song: 「Lemon」 — 米津玄師/);
  assert.match(message, /^\s+2 \| >>> どれほどよかったでしょう$/m);
  assert.match(message, /^\s+1 \| {4} 夢ならば$/m);
});

test("buildUserMessage cắt bớt ngữ cảnh khi lời bài hát quá dài", () => {
  const lines = Array.from({ length: 400 }, (_, i) => `これはとても長い歌詞の行です ${i} abcdefghij`);
  const message = buildUserMessage({ title: "", artist: "", lines, targets: [200], language: "en" });
  assert.ok(message.length < 12_000, `prompt quá dài: ${message.length}`);
  assert.match(message, /^\s+201 \| >>> /m);
});

/* ---------- Cấu hình ---------- */

const ENV_KEYS = ["AI_PROVIDER", "AI_MODEL", "AI_BASE_URL", "AI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"];

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
  try {
    run();
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test("resolveAiConfig tự phát hiện nhà cung cấp từ biến môi trường", () => {
  withEnv({ GEMINI_API_KEY: "g-key" }, () => {
    assert.deepEqual(resolveAiConfig(), { provider: "gemini", apiKey: "g-key", model: "gemini-4-hydrogen", baseUrl: undefined });
  });
  withEnv({ OPENAI_API_KEY: "o-key", AI_MODEL: "custom-model" }, () => {
    assert.equal(resolveAiConfig().provider, "openai");
    assert.equal(resolveAiConfig().model, "custom-model");
  });
  withEnv({}, () => {
    assert.throws(() => resolveAiConfig(), (err) => err instanceof AiError && err.code === "AI_NOT_CONFIGURED");
  });
});

test("resolveAiConfig ưu tiên key do người dùng nhập và không cho phép base URL tùy ý", () => {
  const headers = new Headers({ "x-ai-provider": "anthropic", "x-ai-key": "user-key", "x-ai-model": "my-model" });
  withEnv({ GEMINI_API_KEY: "server-key" }, () => {
    assert.deepEqual(resolveAiConfig(headers), {
      provider: "anthropic",
      apiKey: "user-key",
      model: "my-model",
    });
  });
  const blocked = new Headers({ "x-ai-provider": "openai-compatible", "x-ai-key": "user-key" });
  assert.throws(() => resolveAiConfig(blocked), (err) => err instanceof AiError && err.code === "AI_NOT_CONFIGURED");
});

/* ---------- Phân tích end-to-end với fetch giả lập ---------- */

const realFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const OPENAI_CONFIG: AiConfig = { provider: "openai", apiKey: "test-key", model: "test-model" };
const LYRICS = ["君の名は。", "まだ見ぬ景色を"];

function modelReply() {
  return {
    lines: [
      {
        index: 1,
        original: "君の名は。",
        furigana: [
          { base: "君", reading: "きみ" },
          { base: "の名は。", reading: "" },
        ],
        kana: "きみのなは。",
        romaji: "kimi no na wa",
        literal: "Tên của cậu là.",
        natural: "Tên cậu là gì nhỉ?",
        contextNote: "",
        level: "N5",
        grammar: [
          {
            pattern: "～は",
            surface: "は",
            level: "N5",
            levelNote: "",
            tags: ["standard"],
            meaning: "trợ từ chủ đề",
            nuance: "",
            example: "",
          },
        ],
        vocab: [
          {
            surface: "君",
            dictionaryForm: "君",
            reading: "きみ",
            pos: "noun",
            meaning: "cậu",
            level: "N4",
            levelNote: "",
            note: "",
          },
        ],
        notes: [],
      },
      {
        index: 2,
        original: "まだ見ぬ景色を",
        furigana: [
          { base: "まだ", reading: "" },
          { base: "見", reading: "み" },
          { base: "ぬ", reading: "" },
          { base: "景色", reading: "けしき" },
          { base: "を", reading: "" },
        ],
        kana: "まだみぬけしきを",
        romaji: "mada minu keshiki o",
        literal: "phong cảnh chưa từng thấy",
        natural: "những cảnh sắc chưa từng thấy",
        contextNote: "",
        level: "N2",
        grammar: [
          {
            pattern: "～ぬ",
            surface: "ぬ",
            level: "OUT",
            levelNote: "văn cổ",
            tags: ["archaic"],
            meaning: "phủ định trang trọng",
            nuance: "",
            example: "",
          },
          {
            pattern: "～わけがない",
            surface: "わけがない",
            level: "N3",
            levelNote: "",
            tags: ["standard"],
            meaning: "không thể nào",
            nuance: "",
            example: "",
          },
        ],
        vocab: [],
        notes: [],
      },
    ],
  };
}

beforeEach(() => {
  process.env.AI_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "uta-cache-"));
  clearMemoryCache();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.AI_CACHE_DIR;
});

test("analyzeLines gọi AI một lần cho cả lô, loại bỏ mục bịa và dùng lại bộ nhớ đệm", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse({ choices: [{ message: { content: JSON.stringify(modelReply()) } }] });
  }) as typeof fetch;

  const first = await analyzeLines(
    { song: { title: "Tên bài", artist: "Ca sĩ" }, lines: LYRICS, targets: [0, 1], language: "vi" },
    OPENAI_CONFIG,
  );
  assert.equal(calls, 1);
  assert.equal(first.meta.generated, 2);
  assert.equal(first.meta.cached, 0);
  assert.equal(first.error, undefined);
  assert.equal(first.results["0"].furigana[0].reading, "きみ");
  assert.deepEqual(
    first.results["1"].grammar.map((g) => g.pattern),
    ["～ぬ"],
    "mẫu không có trong câu phải bị loại",
  );

  const second = await analyzeLines(
    { song: { title: "Tên bài", artist: "Ca sĩ" }, lines: LYRICS, targets: [0, 1], language: "vi" },
    OPENAI_CONFIG,
  );
  assert.equal(calls, 1, "lần thứ hai phải lấy từ bộ nhớ đệm");
  assert.equal(second.meta.cached, 2);
  assert.deepEqual(second.results["0"], first.results["0"]);
});

test("analyzeLines chỉ gửi những dòng chưa có trong bộ nhớ đệm", async () => {
  const bodies: string[] = [];
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body));
    return jsonResponse({ choices: [{ message: { content: JSON.stringify(modelReply()) } }] });
  }) as typeof fetch;

  await analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, OPENAI_CONFIG);
  assert.equal(bodies.length, 1);

  const second = await analyzeLines(
    { song: { title: "", artist: "" }, lines: LYRICS, targets: [0, 1], language: "vi" },
    OPENAI_CONFIG,
  );
  assert.equal(bodies.length, 2);
  assert.match(bodies[1], />>> まだ見ぬ景色を/);
  assert.doesNotMatch(bodies[1], />>> 君の名は。/);
  assert.equal(second.meta.cached, 1);
  assert.equal(second.meta.generated, 1);
  assert.ok(second.results["1"]);
});

test("analyzeLines báo lỗi xác thực và giới hạn tốc độ đúng mã", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse({ error: { message: "Incorrect API key" } }, 401);
  }) as typeof fetch;
  await assert.rejects(
    analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, OPENAI_CONFIG),
    (err) => err instanceof AiError && err.code === "AI_AUTH" && err.status === 401,
  );
  assert.equal(calls, 1, "lỗi xác thực không được thử lại");

  // 429 kèm yêu cầu chờ lâu → báo lỗi ngay, không bắt người dùng đợi.
  calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse({ error: { message: "Rate limit" } }, 429, { "retry-after": "120" });
  }) as typeof fetch;
  await assert.rejects(
    analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, OPENAI_CONFIG),
    (err) => err instanceof AiError && err.code === "AI_RATE_LIMIT",
  );
  assert.equal(calls, 1);
});

test("analyzeLines tự chờ và thử lại khi bị giới hạn tốc độ tạm thời", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) return jsonResponse({ error: { message: "Rate limit" } }, 429, { "retry-after": "0" });
    return jsonResponse({ choices: [{ message: { content: JSON.stringify(modelReply()) } }] });
  }) as typeof fetch;

  const result = await analyzeLines(
    { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" },
    OPENAI_CONFIG,
  );
  assert.equal(calls, 2);
  assert.ok(result.results["0"]);
});

const GEMINI_CONFIG: AiConfig = { provider: "gemini", apiKey: "g", model: "gemini-4-hydrogen" };

function geminiReply() {
  return {
    status: "completed",
    steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ lines: [modelReply().lines[0]] }) }] }],
  };
}

test("analyzeLines chuyển sang model dự phòng khi model chính quá tải và đệm theo model đó", async () => {
  const requests: Array<Record<string, unknown>> = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    requests.push(body);
    if (body.model === "gemini-4-hydrogen") {
      return jsonResponse({ error: { message: "gemini-4-hydrogen is currently experiencing high demand" } }, 503);
    }
    return jsonResponse(geminiReply());
  }) as typeof fetch;

  const input = { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" as const };
  const first = await analyzeLines(input, GEMINI_CONFIG);
  assert.deepEqual(
    requests.map((body) => body.model),
    ["gemini-4-hydrogen", "gemini-3.8-flash"],
    "model chính hỏng thì thử ngay model kế tiếp, không gọi lại model chính",
  );
  assert.equal(first.meta.model, "gemini-3.8-flash");
  assert.equal(first.meta.fallbackFrom, "gemini-4-hydrogen");
  assert.equal(first.meta.generated, 1);
  assert.ok(first.results["0"]);

  // Lần sau: kết quả của model dự phòng đã có trong bộ nhớ đệm nên trả về ngay,
  // không gọi lại model nào (kể cả model chính đang hỏng).
  const second = await analyzeLines(input, GEMINI_CONFIG);
  assert.equal(requests.length, 2, "không gọi lại AI khi đã có kết quả đệm của model dự phòng");
  assert.equal(second.meta.cached, 1);
  assert.equal(second.meta.generated, 0);
  assert.equal(second.meta.model, "gemini-3.8-flash");
  assert.equal(second.meta.fallbackFrom, "gemini-4-hydrogen");
  assert.deepEqual(second.results["0"], first.results["0"]);
});

test("analyzeLines ưu tiên bản đệm của model chính, sau đó mới tới model dự phòng", async () => {
  const input = { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" as const };
  const keyFor = (model: string) =>
    buildLineCacheKey({
      language: "vi",
      provider: "gemini",
      model,
      title: "",
      artist: "",
      lyricsHash: hashLyrics(LYRICS),
      line: LYRICS[0],
    });

  // Lần đầu: model chính quá tải nên model dự phòng sinh kết quả (đệm theo model đó).
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    if (body.model === "gemini-4-hydrogen") {
      return jsonResponse({ error: { message: "high demand" } }, 503);
    }
    return jsonResponse(geminiReply());
  }) as typeof fetch;
  const first = await analyzeLines(input, GEMINI_CONFIG);
  assert.equal(first.meta.model, "gemini-3.8-flash");

  // Có thêm bản đệm của model chính: phải dùng bản này và không gọi AI.
  await cacheSet(keyFor("gemini-4-hydrogen"), { ...first.results["0"], natural: "bản của model chính" });
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse(geminiReply());
  }) as typeof fetch;

  const second = await analyzeLines(input, GEMINI_CONFIG);
  assert.equal(calls, 0, "không gọi AI khi cả hai model đã có bản đệm");
  assert.equal(second.results["0"].natural, "bản của model chính");
  assert.equal(second.meta.model, "gemini-4-hydrogen");
  assert.equal(second.meta.fallbackFrom, undefined);
  assert.equal(second.meta.cached, 1);

  // Chỉ còn bản đệm của model dự phòng: vẫn dùng lại được, không gọi lại model chính.
  process.env.AI_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "uta-cache-"));
  clearMemoryCache();
  await cacheSet(keyFor("gemini-3.8-flash"), first.results["0"]);
  const third = await analyzeLines(input, GEMINI_CONFIG);
  assert.equal(calls, 0, "không gọi lại model chính khi model dự phòng đã có bản đệm");
  assert.equal(third.meta.model, "gemini-3.8-flash");
  assert.equal(third.meta.cached, 1);
});

test("analyzeLines không dùng model dự phòng khi key sai và dừng khi hết model", async () => {
  // Key sai (401) → không thử model khác.
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse({ error: { message: "API key not valid" } }, 401);
  }) as typeof fetch;
  await assert.rejects(
    analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, GEMINI_CONFIG),
    (err) => err instanceof AiError && err.code === "AI_AUTH",
  );
  assert.equal(calls, 1);

  // Mọi model đều hết lượt (429) → báo lỗi giới hạn tốc độ của lần thử cuối.
  const models: string[] = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    models.push((JSON.parse(String(init?.body)) as Record<string, unknown>).model as string);
    return jsonResponse({ error: { message: "RESOURCE_EXHAUSTED" } }, 429, { "retry-after": "120" });
  }) as typeof fetch;
  await assert.rejects(
    analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, GEMINI_CONFIG),
    (err) => err instanceof AiError && err.code === "AI_RATE_LIMIT",
  );
  assert.deepEqual(models, ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);

  // Tắt hẳn dự phòng bằng biến môi trường.
  models.length = 0;
  process.env.AI_FALLBACK_MODELS = "";
  try {
    await assert.rejects(
      analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, GEMINI_CONFIG),
      (err) => err instanceof AiError && err.code === "AI_RATE_LIMIT",
    );
  } finally {
    delete process.env.AI_FALLBACK_MODELS;
  }
  assert.deepEqual(models, ["gemini-4-hydrogen"]);
});

test("analyzeLines báo mã AI_OVERLOADED khi mọi model đều quá tải", async () => {
  const models: string[] = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    models.push((JSON.parse(String(init?.body)) as Record<string, unknown>).model as string);
    return jsonResponse(
      { error: { code: 503, message: "This model is currently experiencing high demand.", status: "UNAVAILABLE" } },
      503,
    );
  }) as typeof fetch;

  await assert.rejects(
    analyzeLines({ song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" }, GEMINI_CONFIG),
    (err) => err instanceof AiError && err.code === "AI_OVERLOADED" && err.status === 503,
  );
  // Mỗi model chỉ gọi một lần: 503 là quá tải nên không thử lại cùng model.
  assert.deepEqual(models, [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ]);
});

test("adapter Gemini gửi đúng định dạng Interactions API và đọc được steps", async () => {
  let requestBody: Record<string, unknown> = {};
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return jsonResponse({
      status: "completed",
      steps: [
        { type: "thought", content: [{ type: "text", text: "suy nghĩ nội bộ" }] },
        { type: "model_output", content: [{ type: "text", text: JSON.stringify({ lines: [modelReply().lines[0]] }) }] },
      ],
      usage: { total_input_tokens: 120, total_output_tokens: 340 },
    });
  }) as typeof fetch;

  const result = await analyzeLines(
    { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "en" },
    { provider: "gemini", apiKey: "g", model: "gemini-4-hydrogen" },
  );

  assert.equal(requestBody.model, "gemini-4-hydrogen");
  assert.equal(requestBody.store, false);
  assert.equal(typeof requestBody.system_instruction, "string");
  assert.equal(typeof requestBody.input, "string");
  assert.deepEqual(requestBody.response_format, {
    type: "text",
    mime_type: "application/json",
    schema: ANALYSIS_JSON_SCHEMA,
  });
  const generationConfig = requestBody.generation_config as Record<string, unknown>;
  assert.equal(generationConfig.thinking_level, "low");
  assert.equal(generationConfig.max_output_tokens, 7000);
  assert.equal(geminiThinkingLevel(), "low");
  process.env.AI_THINKING_LEVEL = "medium";
  assert.equal(geminiThinkingLevel(), "medium");
  process.env.AI_THINKING_LEVEL = "minimal";
  assert.equal(geminiThinkingLevel(), "low", "mức không hợp lệ phải quay về mặc định");
  delete process.env.AI_THINKING_LEVEL;
  assert.equal(requestBody.thinking_level, undefined, "thinking_level phải nằm trong generation_config");
  assert.equal(requestBody.temperature, undefined);
  assert.doesNotMatch(
    String(requestBody.system_instruction),
    /JSON SCHEMA/,
    "schema đã nằm trong response_format nên không lặp lại trong prompt",
  );
  assert.deepEqual(result.meta.usage, { inputTokens: 120, outputTokens: 340 });
  assert.ok(result.results["0"]);
  assert.equal(result.results["0"].literal, "Tên của cậu là.");
});

test("adapter Gemini hạ dần payload khi bị từ chối và fallback sang generateContent", async () => {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const gemini = { provider: "gemini", apiKey: "g", model: "gemini-4-hydrogen" } as const;
  const input = { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" as const };
  // Mỗi phần dùng một thư mục đệm mới để không phụ thuộc vào việc bản đệm của phần trước
  // đã được ghi xong file hay chưa.
  const freshCache = () => {
    process.env.AI_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "uta-cache-"));
    clearMemoryCache();
  };

  // 1) Bị từ chối generation_config → bỏ generation_config (vẫn giữ structured output).
  freshCache();
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    if (requests.length === 1) return jsonResponse({ error: { message: "Unknown name generation_config" } }, 400);
    return jsonResponse({
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ lines: [modelReply().lines[0]] }) }] }],
    });
  }) as typeof fetch;

  const first = await analyzeLines(input, gemini);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body.generation_config !== undefined, true);
  assert.equal(requests[1].body.generation_config, undefined);
  assert.equal(requests[1].body.response_format !== undefined, true);
  assert.ok(first.results["0"]);

  // 2) Bị từ chối cả response_format → chỉ còn payload tối thiểu.
  requests.length = 0;
  freshCache();
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    if (requests.length <= 2) return jsonResponse({ error: { message: "response_format is not supported" } }, 400);
    return jsonResponse({
      steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ lines: [modelReply().lines[0]] }) }] }],
    });
  }) as typeof fetch;

  const second = await analyzeLines({ ...input, language: "en" as const }, gemini);
  assert.equal(requests.length, 3);
  assert.equal(requests[2].body.response_format, undefined);
  assert.equal(requests[2].body.generation_config, undefined);
  assert.match(
    String(requests[2].body.system_instruction),
    /JSON SCHEMA/,
    "khi không còn structured output thì prompt phải mô tả schema",
  );
  assert.ok(second.results["0"]);

  // 3) Không có endpoint /interactions → dùng generateContent.
  requests.length = 0;
  freshCache();
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    if (String(url).endsWith("/interactions")) return jsonResponse({ error: { message: "Not found" } }, 404);
    return jsonResponse({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ lines: [modelReply().lines[0]] }) }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
    });
  }) as typeof fetch;

  const third = await analyzeLines(input, gemini);
  assert.equal(requests.length, 2);
  assert.match(requests[1].url, /\/models\/gemini-4-hydrogen:generateContent$/);
  const generationConfig = requests[1].body.generationConfig as Record<string, unknown>;
  assert.equal(generationConfig.responseMimeType, "application/json");
  assert.ok(third.results["0"]);
  assert.deepEqual(third.meta.usage, { inputTokens: 10, outputTokens: 20 });
});

test("adapter Gemini báo lỗi rõ ràng khi kết quả bị cắt vì giới hạn độ dài", async () => {
  globalThis.fetch = (async () =>
    jsonResponse({
      status: "incomplete",
      steps: [{ type: "model_output", content: [{ type: "text", text: '{"lines":[{"index":1,"original":"君の名は。"' }] }],
    })) as typeof fetch;

  await assert.rejects(
    analyzeLines(
      { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" },
      { provider: "gemini", apiKey: "g", model: "gemini-4-hydrogen" },
    ),
    (err) => err instanceof AiError && err.code === "AI_RESPONSE" && /chưa đầy đủ/.test(err.message),
  );
});

test("adapter Anthropic gửi output_config.format và xử lý stop_reason", async () => {
  const requests: Array<Record<string, unknown>> = [];
  const claude = { provider: "anthropic", apiKey: "a", model: "claude-sonnet-5-5" } as const;
  const input = { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" as const };

  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return jsonResponse({
      content: [{ type: "text", text: JSON.stringify({ lines: [modelReply().lines[0]] }) }],
      stop_reason: "end_turn",
      usage: { input_tokens: 11, output_tokens: 22 },
    });
  }) as typeof fetch;

  const ok = await analyzeLines(input, claude);
  assert.equal(requests[0].model, "claude-sonnet-5-5");
  assert.equal(requests[0].max_tokens, 7000);
  assert.equal(typeof requests[0].system, "string");
  assert.deepEqual(requests[0].output_config, {
    format: { type: "json_schema", schema: ANALYSIS_JSON_SCHEMA },
  });
  assert.deepEqual(ok.meta.usage, { inputTokens: 11, outputTokens: 22 });
  assert.ok(ok.results["0"]);

  // Từ chối trả lời → báo lỗi rõ ràng.
  clearMemoryCache();
  globalThis.fetch = (async () =>
    jsonResponse({ content: [{ type: "text", text: "Tôi không thể..." }], stop_reason: "refusal" })) as typeof fetch;
  await assert.rejects(
    analyzeLines(input, claude),
    (err) => err instanceof AiError && err.code === "AI_RESPONSE" && /từ chối/.test(err.message),
  );

  // Chạm giới hạn độ dài → JSON bị cắt, thông báo phải nói rõ nguyên nhân.
  clearMemoryCache();
  globalThis.fetch = (async () =>
    jsonResponse({
      content: [{ type: "text", text: '{"lines":[{"index":1,"original":"君の名は。"' }],
      stop_reason: "max_tokens",
    })) as typeof fetch;
  await assert.rejects(
    analyzeLines(input, claude),
    (err) => err instanceof AiError && err.code === "AI_RESPONSE" && /chưa đầy đủ/.test(err.message),
  );
});

test("adapter OpenAI báo lỗi rõ ràng khi finish_reason là length", async () => {
  globalThis.fetch = (async () =>
    jsonResponse({
      choices: [
        {
          message: { content: '{"lines":[{"index":1,"original":"君の名は。"' },
          finish_reason: "length",
        },
      ],
    })) as typeof fetch;

  await assert.rejects(
    analyzeLines(
      { song: { title: "", artist: "" }, lines: LYRICS, targets: [0], language: "vi" },
      OPENAI_CONFIG,
    ),
    (err) => err instanceof AiError && err.code === "AI_RESPONSE" && /chưa đầy đủ/.test(err.message),
  );
});
