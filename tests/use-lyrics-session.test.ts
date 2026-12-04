import "./helpers/dom"; // phải đứng đầu file: react-dom cần window/document ngay khi nạp

import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

import { DEFAULT_AI_SETTINGS } from "../src/lib/client/settings";
import {
  useLyricsSession,
  type LyricsSessionOptions,
} from "../src/lib/client/use-lyrics-session";
import type { AnalyzeRequest, Language, LineAnalysis, Song } from "../src/lib/types";

/* ---------- Dữ liệu mẫu ---------- */

const LINES = ["一行目", "二行目", "三行目", "四行目", "五行目"];

const SONG: Song = {
  id: "lrclib:1",
  title: "Bài thử",
  artist: "Ca sĩ",
  source: "lrclib",
  items: LINES.map((text) => ({ type: "line" as const, text })),
};

function analysisFor(line: string, language: Language): LineAnalysis {
  return {
    original: line,
    furigana: [{ base: line, reading: "" }],
    kana: "",
    romaji: "",
    literal: `sát nghĩa: ${line}`,
    natural: `${language}: ${line}`,
    contextNote: "",
    level: "N5",
    grammar: [],
    vocab: [],
    notes: [],
  };
}

/* ---------- fetch giả ---------- */

type SongHandler = (id: string, init?: RequestInit) => Response | Promise<Response>;
type AnalyzeHandler = (payload: AnalyzeRequest) => Response | Promise<Response>;

const realFetch = globalThis.fetch;
let songRequests: string[] = [];
let analyzeCalls: AnalyzeRequest[] = [];
let songHandler: SongHandler | null = null;
let analyzeHandler: AnalyzeHandler = analyzeReply;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function analyzeReply(payload: AnalyzeRequest): Response {
  const results: Record<string, LineAnalysis> = {};
  for (const index of payload.targets) {
    results[String(index)] = analysisFor(payload.lines[index], payload.language);
  }
  return jsonResponse({
    results,
    meta: {
      provider: "gemini",
      model: "test-model",
      cached: 0,
      generated: payload.targets.length,
      durationMs: 1,
    },
  });
}

const fetchStub = (async (input: unknown, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("/api/lyrics/")) {
    const id = decodeURIComponent(url.slice("/api/lyrics/".length).split("?")[0]);
    songRequests.push(id);
    return songHandler ? songHandler(id, init) : jsonResponse({ song: { ...SONG, id } });
  }
  if (url === "/api/analyze") {
    const payload = JSON.parse(String(init?.body)) as AnalyzeRequest;
    analyzeCalls.push(payload);
    return analyzeHandler(payload);
  }
  throw new Error(`fetch không mong đợi: ${url}`);
}) as unknown as typeof fetch;

/* ---------- Môi trường render hook ---------- */

type Session = ReturnType<typeof useLyricsSession>;

interface Harness {
  readonly current: Session;
  rerender(language: Language): Promise<void>;
  unmount(): Promise<void>;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Chờ chuỗi promise của fetch giả chạy xong và React cập nhật xong. */
async function settle(ticks = 4): Promise<void> {
  for (let i = 0; i < ticks; i += 1) await flush();
}

async function renderSession(
  language: Language = "vi",
  options: LyricsSessionOptions = {},
): Promise<Harness> {
  const result: { current: Session | null } = { current: null };

  function Probe({ lang }: { lang: Language }) {
    result.current = useLyricsSession(lang, DEFAULT_AI_SETTINGS, options);
    return null;
  }

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(Probe, { lang: language }));
  });

  return {
    get current() {
      assert.ok(result.current, "hook chưa được render");
      return result.current;
    },
    async rerender(next: Language) {
      await act(async () => {
        root.render(createElement(Probe, { lang: next }));
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

/**
 * Bản chụp giá trị mới nhất của hook. Các lệnh `assert.equal` thu hẹp kiểu của biểu thức
 * được so sánh, nên đọc lại qua bản chụp giúp TypeScript không giữ kiểu của lần assert trước.
 */
function snapshot(session: Harness): Session {
  return { ...session.current };
}

/** Render hook với một bài hát đã nạp sẵn. */
async function renderWithSong(options: LyricsSessionOptions = {}): Promise<Harness> {
  const session = await renderSession("vi", options);
  await act(async () => {
    session.current.applySong(SONG);
  });
  return session;
}

beforeEach(() => {
  globalThis.fetch = fetchStub;
  songRequests = [];
  analyzeCalls = [];
  songHandler = null;
  analyzeHandler = analyzeReply;
  // Mỗi bài kiểm thử bắt đầu như một tab mới: không có bản lưu phiên, thanh địa chỉ trống.
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  globalThis.fetch = realFetch;
  document.body.replaceChildren();
});

/* ---------- Chọn dòng ---------- */

test("toggleLine: click thường chọn một dòng, Shift+click chọn khoảng từ điểm neo", async () => {
  const session = await renderWithSong();
  assert.deepEqual(session.current.lines, LINES);

  await act(async () => {
    session.current.toggleLine(0, false);
  });
  assert.deepEqual(session.current.selected, [0]);

  await act(async () => {
    session.current.toggleLine(3, true);
  });
  assert.deepEqual(
    session.current.selected,
    [0, 1, 2, 3],
    "điểm neo phải được đọc trước khi cập nhật state, nếu không khoảng chọn sẽ bị thu về 1 dòng",
  );

  // Bấm thường vào dòng 1: tắt dòng đó, và dòng 1 trở thành điểm neo mới.
  await act(async () => {
    session.current.toggleLine(1, false);
  });
  assert.deepEqual(session.current.selected, [0, 2, 3]);

  await act(async () => {
    session.current.toggleLine(4, true);
  });
  assert.deepEqual(session.current.selected, [0, 1, 2, 3, 4]);

  await session.unmount();
});

test("applySong xóa lựa chọn và kết quả cũ, gọi onSongApplied", async () => {
  let applied = 0;
  const session = await renderWithSong({ onSongApplied: () => (applied += 1) });
  assert.equal(applied, 1);

  await act(async () => {
    session.current.toggleLine(1, false);
    session.current.analyzeOne(2);
    await settle();
  });
  assert.equal(session.current.entries.length, 2);
  assert.equal(session.current.entries[1].analysis?.natural, "vi: 三行目");
  assert.ok(session.current.meta);

  await act(async () => {
    session.current.applySong({ ...SONG, title: "Bài khác" });
  });
  assert.equal(applied, 2);
  assert.equal(session.current.song?.title, "Bài khác");
  assert.deepEqual(session.current.selected, []);
  assert.deepEqual(session.current.entries, []);
  assert.equal(session.current.meta, null);
  assert.equal(session.current.globalError, null);
  assert.equal(session.current.pendingCount, 0);

  await session.unmount();
});

/* ---------- Tải bài hát ---------- */

test("loadSong nạp bài hát và bỏ qua lần tải bị hủy", async () => {
  let applied = 0;
  const session = await renderSession("vi", { onSongApplied: () => (applied += 1) });

  // Lần tải đầu bị treo cho tới khi bị hủy.
  songHandler = (_id, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError")),
      );
    });
  let first!: Promise<void>;
  await act(async () => {
    first = session.current.loadSong("lrclib:1");
  });
  assert.equal(session.current.loadingSong, true);

  // Lần tải thứ hai trả về ngay và hủy lần đầu.
  songHandler = null;
  await act(async () => {
    await session.current.loadSong("lrclib:2");
  });
  await first;

  assert.deepEqual(songRequests, ["lrclib:1", "lrclib:2"]);
  assert.equal(session.current.song?.id, "lrclib:2");
  assert.equal(applied, 1, "chỉ bài được nạp thành công mới gọi onSongApplied");
  assert.equal(session.current.loadingSong, false);
  assert.equal(session.current.songError, null);

  await session.unmount();
});

test("loadSong báo lỗi có mã khi máy chủ từ chối", async () => {
  let applied = 0;
  const session = await renderSession("vi", { onSongApplied: () => (applied += 1) });
  songHandler = () =>
    jsonResponse({ error: { code: "LYRICS_NOT_FOUND", message: "Không tìm thấy" } }, 404);

  await act(async () => {
    await session.current.loadSong("lrclib:9");
  });

  assert.deepEqual(session.current.songError, {
    code: "LYRICS_NOT_FOUND",
    message: "Không tìm thấy",
  });
  assert.equal(session.current.song, null);
  assert.equal(session.current.loadingSong, false);
  assert.equal(applied, 0);

  await session.unmount();
});

test("hủy yêu cầu tải bài khi component bị gỡ", async () => {
  const session = await renderSession();
  let aborted = false;
  songHandler = (_id, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new DOMException("Aborted", "AbortError"));
      });
    });

  let pending!: Promise<void>;
  await act(async () => {
    pending = session.current.loadSong("lrclib:1");
  });
  await session.unmount();
  await pending;

  assert.equal(aborted, true);
});

/* ---------- Phân tích ---------- */

test("analyzeSelected chỉ gửi những dòng chưa có kết quả và cập nhật bảng phân tích", async () => {
  let switched = 0;
  const session = await renderWithSong({ onSwitchToAnalysis: () => (switched += 1) });

  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(1, false);
  });
  assert.equal(session.current.pendingCount, 2);
  assert.equal(session.current.analyzed.size, 0);

  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(switched, 1);
  assert.equal(analyzeCalls.length, 1);
  assert.deepEqual(analyzeCalls[0].targets, [0, 1]);
  assert.equal(analyzeCalls[0].language, "vi");
  assert.deepEqual(analyzeCalls[0].lines, LINES);
  assert.equal(session.current.pendingCount, 0);
  assert.equal(session.current.analyzed.has(0), true);
  assert.deepEqual(
    session.current.entries.map((entry) => entry.analysis?.natural),
    ["vi: 一行目", "vi: 二行目"],
  );
  assert.equal(session.current.meta?.generated, 2);

  // Chọn thêm dòng 2: chỉ dòng mới được gửi đi.
  await act(async () => {
    session.current.toggleLine(2, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(analyzeCalls.length, 2);
  assert.deepEqual(analyzeCalls[1].targets, [2]);
  assert.equal(session.current.entries.length, 3);
  assert.equal(switched, 2);

  // Không còn dòng nào chờ: bấm phân tích không gọi AI và không chuyển tab.
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(analyzeCalls.length, 2);
  assert.equal(switched, 2);

  await session.unmount();
});

test("analyzeOne thêm dòng vào lựa chọn, không gọi trùng cho dòng đã có hoặc đang tải", async () => {
  let switched = 0;
  const session = await renderWithSong({ onSwitchToAnalysis: () => (switched += 1) });

  await act(async () => {
    session.current.analyzeOne(3);
    await settle();
  });
  assert.deepEqual(session.current.selected, [3]);
  assert.equal(analyzeCalls.length, 1);
  assert.deepEqual(analyzeCalls[0].targets, [3]);
  assert.equal(switched, 1);

  // Dòng đã có kết quả: chỉ chuyển tab, không gọi lại AI.
  await act(async () => {
    session.current.analyzeOne(3);
    await settle();
  });
  assert.equal(analyzeCalls.length, 1);
  assert.equal(switched, 2);

  // Dòng đang tải: không gọi trùng.
  let release!: () => void;
  analyzeHandler = (payload) =>
    new Promise<Response>((resolve) => {
      release = () => resolve(analyzeReply(payload));
    });
  await act(async () => {
    session.current.analyzeOne(1);
  });
  await act(async () => {
    session.current.analyzeOne(1);
  });
  assert.equal(analyzeCalls.length, 2, "dòng đang tải không bị gọi trùng");
  assert.equal(session.current.anyLoading, true);
  assert.equal(session.current.entries.find((entry) => entry.index === 1)?.loading, true);

  await act(async () => {
    release();
    await settle();
  });
  assert.equal(session.current.anyLoading, false);
  assert.equal(session.current.entries.find((entry) => entry.index === 1)?.analysis?.natural, "vi: 二行目");

  await session.unmount();
});

test("phân tích nhiều dòng được chia lô 4 câu, tối đa 2 lô chạy song song", async () => {
  const session = await renderSession();
  const song: Song = {
    ...SONG,
    items: Array.from({ length: 9 }, (_, index) => ({ type: "line" as const, text: `dòng ${index}` })),
  };
  await act(async () => {
    session.current.applySong(song);
  });
  await act(async () => {
    session.current.setSelected(session.current.lines.map((_, index) => index));
  });

  let inFlight = 0;
  let maxInFlight = 0;
  analyzeHandler = async (payload) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await flush();
    inFlight -= 1;
    return analyzeReply(payload);
  };

  await act(async () => {
    session.current.analyzeSelected();
    await settle(6);
  });

  assert.deepEqual(
    analyzeCalls.map((call) => call.targets),
    [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [8],
    ],
  );
  assert.equal(maxInFlight, 2);
  assert.equal(session.current.entries.every((entry) => entry.analysis !== undefined), true);
  assert.equal(session.current.anyLoading, false);

  await session.unmount();
});

test("prefetchLanguage tải bản ngôn ngữ mới cho những dòng đang xem", async () => {
  const session = await renderWithSong();

  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(2, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(analyzeCalls.length, 1);

  // Chọn thêm dòng 4 (chưa phân tích) rồi đổi ngôn ngữ: chỉ tải bản tiếng Anh
  // của hai dòng đang có kết quả.
  await act(async () => {
    session.current.toggleLine(4, false);
  });
  await act(async () => {
    session.current.prefetchLanguage("en");
    await settle();
  });
  assert.equal(analyzeCalls.length, 2);
  assert.equal(analyzeCalls[1].language, "en");
  assert.deepEqual(analyzeCalls[1].targets, [0, 2]);

  await session.rerender("en");
  assert.deepEqual(
    session.current.entries.map((entry) => entry.analysis?.natural),
    ["en: 一行目", "en: 三行目", undefined],
  );
  assert.equal(session.current.pendingCount, 1, "dòng 4 chưa có bản tiếng Anh thì vẫn chờ phân tích");

  // Đổi lại VI: có sẵn kết quả, không gọi lại AI.
  await session.rerender("vi");
  await act(async () => {
    session.current.prefetchLanguage("vi");
    await settle();
  });
  assert.equal(analyzeCalls.length, 2);
  assert.equal(session.current.entries[0].analysis?.natural, "vi: 一行目");

  await session.unmount();
});

/* ---------- Lỗi ---------- */

test("lỗi cấu hình AI hiện một lần ở đầu bảng, lỗi khác chỉ hiện trên từng dòng", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(1, false);
  });

  analyzeHandler = () =>
    jsonResponse(
      {
        error: {
          code: "AI_NOT_CONFIGURED",
          message: "Chưa cấu hình key",
          detail: "GEMINI_API_KEY",
        },
      },
      503,
    );
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.deepEqual(session.current.globalError, {
    code: "AI_NOT_CONFIGURED",
    message: "Chưa cấu hình key",
    detail: "GEMINI_API_KEY",
  });
  assert.deepEqual(
    session.current.entries.map((entry) => entry.errorCode),
    ["AI_NOT_CONFIGURED", "AI_NOT_CONFIGURED"],
  );
  assert.equal(session.current.anyLoading, false);
  assert.equal(session.current.pendingCount, 2, "dòng lỗi vẫn chờ để bấm thử lại");

  // Lỗi tạm thời của nhà cung cấp: không hiện ở đầu bảng.
  analyzeHandler = () =>
    jsonResponse({ error: { code: "AI_OVERLOADED", message: "Quá tải" } }, 503);
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(session.current.globalError, null);
  assert.deepEqual(
    session.current.entries.map((entry) => entry.errorCode),
    ["AI_OVERLOADED", "AI_OVERLOADED"],
  );

  // Lưu cài đặt mới thì xóa thông báo lỗi cấu hình.
  analyzeHandler = () =>
    jsonResponse({ error: { code: "AI_AUTH", message: "Key sai" } }, 401);
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(snapshot(session).globalError?.code, "AI_AUTH");
  await act(async () => {
    session.current.setGlobalError(null);
  });
  assert.equal(session.current.globalError, null);

  await session.unmount();
});

test("kết quả trả về một phần: dòng có kết quả vẫn hiện, dòng thiếu báo lỗi", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(1, false);
  });

  analyzeHandler = (payload) =>
    jsonResponse({
      results: { "0": analysisFor(payload.lines[0], payload.language) },
      meta: { provider: "gemini", model: "test-model", cached: 0, generated: 1, durationMs: 1 },
      error: { code: "AI_INCOMPLETE", message: "Thiếu 1 câu" },
    });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });

  assert.equal(session.current.entries[0].analysis?.natural, "vi: 一行目");
  assert.equal(session.current.entries[0].errorCode, undefined);
  assert.equal(session.current.entries[1].analysis, undefined);
  assert.equal(session.current.entries[1].errorCode, "AI_INCOMPLETE");
  assert.equal(session.current.globalError, null);
  assert.equal(session.current.pendingCount, 1);

  await session.unmount();
});

/* ---------- Thu gọn thẻ đã phân tích ---------- */

const sorted = (session: Harness) => [...session.current.collapsed].sort((a, b) => a - b);

test("chọn thêm câu chưa dịch: các thẻ đã phân tích tự thu gọn, câu mới vẫn mở", async () => {
  const session = await renderWithSong();

  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(1, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(session.current.analyzed.size, 2);
  assert.equal(session.current.collapsed.size, 0, "vừa phân tích xong thì thẻ vẫn mở để đọc");

  // Chọn thêm câu 3 (chưa dịch): hai thẻ cũ thu gọn lại.
  await act(async () => {
    session.current.toggleLine(2, false);
  });
  assert.deepEqual(sorted(session), [0, 1]);

  // Phân tích câu 3: kết quả mới vẫn mở.
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.deepEqual(sorted(session), [0, 1]);

  // Bấm mở lại thẻ câu 2.
  await act(async () => {
    session.current.toggleCollapsed(1);
  });
  assert.deepEqual(sorted(session), [0]);

  // Chọn tiếp câu 4: các thẻ đã dịch lại thu gọn (kể cả câu 3 vừa dịch).
  await act(async () => {
    session.current.toggleLine(3, false);
  });
  assert.deepEqual(sorted(session), [0, 1, 2]);

  await session.unmount();
});

test("chọn lại câu đã dịch, bỏ chọn hoặc bấm phân tích câu đã có: không thu gọn", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(1, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });

  // Bỏ chọn câu 2 rồi chọn lại: câu này đã có phân tích nên không thu gọn.
  await act(async () => {
    session.current.toggleLine(1, false);
  });
  assert.equal(session.current.collapsed.size, 0);
  await act(async () => {
    session.current.toggleLine(1, false);
  });
  assert.deepEqual(session.current.selected, [0, 1]);
  assert.equal(session.current.collapsed.size, 0);

  // Bấm "Phân tích câu này" trên một câu đã có kết quả: chỉ chọn lại, không thu gọn.
  await act(async () => {
    session.current.toggleLine(0, false);
  });
  await act(async () => {
    session.current.analyzeOne(0);
    await settle();
  });
  assert.equal(session.current.collapsed.size, 0);

  // Chọn tất cả: có câu chưa dịch nên các thẻ đã dịch thu gọn.
  await act(async () => {
    session.current.setSelected([0, 1, 2, 3, 4]);
  });
  assert.deepEqual(sorted(session), [0, 1]);

  await session.unmount();
});

test("bấm phân tích một câu mới: các thẻ đã dịch thu gọn, thẻ mới mở khi có kết quả", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.analyzeOne(0);
    await settle();
  });
  assert.equal(session.current.collapsed.size, 0);

  await act(async () => {
    session.current.analyzeOne(3);
    await settle();
  });
  assert.deepEqual(sorted(session), [0]);
  assert.equal(session.current.entries.find((entry) => entry.index === 3)?.analysis?.natural, "vi: 四行目");

  await session.unmount();
});

test("thu gọn theo từng ngôn ngữ: đổi ngôn ngữ thì thẻ mở lại", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.toggleLine(0, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  await act(async () => {
    session.current.toggleLine(2, false); // câu chưa dịch
  });
  assert.deepEqual(sorted(session), [0]);

  // Đổi sang tiếng Anh: bản tiếng Anh của câu 1 được tải, thẻ tiếng Anh không bị thu gọn.
  await act(async () => {
    session.current.prefetchLanguage("en");
    await settle();
  });
  await session.rerender("en");
  assert.equal(session.current.collapsed.size, 0);
  assert.equal(session.current.entries[0].analysis?.natural, "en: 一行目");

  // Đổi lại tiếng Việt: thẻ tiếng Việt vẫn thu gọn như cũ.
  await session.rerender("vi");
  assert.deepEqual(sorted(session), [0]);

  await session.unmount();
});

test("câu đã dịch vẫn được đánh dấu sau khi bỏ chọn", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.toggleLine(0, false);
    session.current.toggleLine(1, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.deepEqual([...session.current.analyzed].sort((a, b) => a - b), [0, 1]);

  // Bỏ chọn cả hai: kết quả vẫn còn trong phiên nên dòng vẫn được đánh dấu là đã dịch.
  await act(async () => {
    session.current.setSelected([]);
  });
  assert.deepEqual(session.current.selected, []);
  assert.deepEqual([...session.current.analyzed].sort((a, b) => a - b), [0, 1]);

  // Chọn lại: không gọi lại AI.
  await act(async () => {
    session.current.toggleLine(1, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  assert.equal(analyzeCalls.length, 1);
  assert.equal(session.current.entries[0].analysis?.natural, "vi: 二行目");

  await session.unmount();
});

test("đổi bài hát: xóa lựa chọn và trạng thái thu gọn", async () => {
  const session = await renderWithSong();
  await act(async () => {
    session.current.toggleLine(0, false);
  });
  await act(async () => {
    session.current.analyzeSelected();
    await settle();
  });
  await act(async () => {
    session.current.toggleLine(1, false);
  });
  assert.equal(session.current.collapsed.size, 1);

  await act(async () => {
    session.current.applySong({ ...SONG, id: "lrclib:2", title: "Bài khác" });
  });
  assert.deepEqual(session.current.selected, []);
  assert.equal(session.current.collapsed.size, 0);
  assert.equal(session.current.analyzed.size, 0, "bài mới chưa có câu nào được dịch");

  await session.unmount();
});

/* ---------- Thanh địa chỉ và khôi phục sau khi tải lại trang ---------- */

const searchParams = () => new URLSearchParams(window.location.search);

test("mở bài hát thì thanh địa chỉ ghi ?song=<id>; đóng bài hát thì trở về trang tìm kiếm", async () => {
  const session = await renderSession();
  await act(async () => {
    session.current.applySong(SONG);
  });
  assert.equal(searchParams().get("song"), "lrclib:1");
  assert.equal(searchParams().get("title"), "Bài thử");

  await act(async () => {
    session.current.setSong(null);
  });
  assert.equal(window.location.search, "");
  await session.unmount();
});

test("tải lại trang: khôi phục bài hát, lựa chọn, kết quả và trạng thái thu gọn mà không gọi lại API", async () => {
  const first = await renderWithSong();
  await act(async () => {
    first.current.toggleLine(0, false);
    first.current.toggleLine(1, false);
  });
  await act(async () => {
    first.current.analyzeSelected();
    await settle();
  });
  await act(async () => {
    first.current.toggleLine(2, false);
  });
  assert.deepEqual(sorted(first), [0, 1]);
  await first.unmount();

  // "Tải lại trang": hook mới, cùng thanh địa chỉ và cùng sessionStorage.
  songRequests = [];
  analyzeCalls = [];
  const second = await renderSession();
  await settle();
  assert.equal(second.current.song?.id, "lrclib:1");
  assert.deepEqual(second.current.selected, [0, 1, 2]);
  assert.deepEqual(sorted(second), [0, 1]);
  assert.deepEqual(
    second.current.entries.map((entry) => entry.analysis?.natural),
    ["vi: 一行目", "vi: 二行目", undefined],
  );
  assert.equal(second.current.analyzed.has(0), true);
  assert.deepEqual(songRequests, []);
  assert.deepEqual(analyzeCalls, []);
  await second.unmount();
});

test("thanh địa chỉ có bài hát nhưng chưa có bản lưu: tải lại bài hát từ nguồn", async () => {
  window.history.replaceState(null, "", "/?song=lrclib%3A7&title=B%C3%A0i+th%E1%BB%AD");
  const session = await renderSession();
  await settle();
  assert.deepEqual(songRequests, ["lrclib:7"]);
  assert.equal(session.current.song?.id, "lrclib:7");
  assert.equal(searchParams().get("song"), "lrclib:7");
  await session.unmount();
});

test("bài dán thủ công được khôi phục sau khi tải lại trang", async () => {
  const manual: Song = {
    id: null,
    title: "Tự dán",
    artist: "",
    source: "manual",
    items: [{ type: "line", text: "一行目" }],
  };
  const first = await renderSession();
  await act(async () => {
    first.current.applySong(manual);
  });
  assert.equal(window.location.search, "");
  await first.unmount();

  const second = await renderSession();
  await settle();
  assert.equal(second.current.song?.title, "Tự dán");
  assert.deepEqual(second.current.lines, ["一行目"]);
  assert.deepEqual(songRequests, []);
  await second.unmount();
});

test("đóng bài hát: bản lưu bị xóa, tải lại trang không mở lại bài cũ", async () => {
  const first = await renderWithSong();
  await act(async () => {
    first.current.setSong(null);
  });
  await first.unmount();

  const second = await renderSession();
  await settle();
  assert.equal(second.current.song, null);
  assert.deepEqual(songRequests, []);
  await second.unmount();
});

test("bản lưu hỏng: bỏ qua và tải lại bài hát ghi trong thanh địa chỉ", async () => {
  window.sessionStorage.setItem("uk-session", "{không phải JSON");
  window.history.replaceState(null, "", "/?song=lrclib%3A1");
  const session = await renderSession();
  await settle();
  assert.deepEqual(songRequests, ["lrclib:1"]);
  assert.equal(session.current.song?.id, "lrclib:1");
  await session.unmount();
});
