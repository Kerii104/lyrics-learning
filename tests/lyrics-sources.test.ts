import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { getLyrics, LyricsError, searchLyrics } from "../src/lib/lyrics";
import {
  buildLrclibQueries,
  buildVocaDbQueries,
  dedupeResults,
  parseSongId,
  rankResults,
  scoreName,
} from "../src/lib/lyrics/query";
import { normalizeVocaDbLyrics, pickDisplayName, pickJapaneseLyrics } from "../src/lib/lyrics/vocadb";
import type { LyricsSearchResult } from "../src/lib/types";

/* ---------- Hàm thuần ---------- */

test("buildLrclibQueries thêm các truy vấn khoan dung hơn", () => {
  assert.deepEqual(buildLrclibQueries("Eve インフェルノ"), ["Eve インフェルノ", "インフェルノ", "Eve"]);
  assert.deepEqual(buildLrclibQueries("Kenshi Yonezu Idol"), ["Kenshi Yonezu Idol", "Idol", "Kenshi"]);
  assert.deepEqual(buildLrclibQueries("君の名は。 RADWIMPS"), ["君の名は。 RADWIMPS", "君の名は。", "RADWIMPS"]);
  assert.deepEqual(buildLrclibQueries("ヨアソビ アイドル"), ["ヨアソビ アイドル", "アイドル", "ヨアソビ"]);
  assert.deepEqual(buildLrclibQueries("Lemon"), ["Lemon"]);
  assert.ok(buildLrclibQueries("A B C D E").length <= 4);
});

test("buildVocaDbQueries đưa ra các ứng viên tên bài", () => {
  assert.deepEqual(buildVocaDbQueries("千本桜"), ["千本桜"]);
  assert.deepEqual(buildVocaDbQueries("Lemon"), ["Lemon"]);
  assert.deepEqual(buildVocaDbQueries("初音ミク 千本桜"), ["初音ミク 千本桜", "千本桜"]);
  assert.deepEqual(buildVocaDbQueries("米津玄師 Lemon"), ["米津玄師", "Lemon"]);
  assert.deepEqual(buildVocaDbQueries("SHIAWASE FOR YOU!"), ["SHIAWASE FOR YOU!", "YOU!"]);
  assert.deepEqual(buildVocaDbQueries("   "), []);
});

test("scoreName và pickDisplayName chọn tên bài khớp với từ khóa", () => {
  assert.equal(scoreName("SHIAWASE FOR YOU!", "SHIAWASE FOR YOU!"), 3.5);
  assert.equal(scoreName("SHIAWASE FOR YOU!", "しあわせふぉーゆー！！"), 0);

  const names = ["しあわせふぉーゆー！！", "SHIAWASE FOR YOU!", "HAPPINESS FOR YOU!"];
  assert.equal(pickDisplayName(names, "SHIAWASE FOR YOU!"), "SHIAWASE FOR YOU!");
  assert.equal(pickDisplayName(names, "しあわせふぉーゆー"), "しあわせふぉーゆー！！");
  assert.equal(pickDisplayName(["千本桜"], "千本桜"), "千本桜");
  assert.equal(pickDisplayName([], "x"), "");
});

const result = (overrides: Partial<LyricsSearchResult>): LyricsSearchResult => ({
  id: "lrclib:1",
  title: "",
  artist: "",
  album: "",
  duration: null,
  synced: false,
  source: "lrclib",
  ...overrides,
});

test("rankResults đưa bài khớp đủ mọi từ khóa lên đầu", () => {
  const ranked = rankResults("Kenshi Yonezu Idol", [
    result({ id: "lrclib:1", title: "Idol", artist: "YOASOBI" }),
    result({ id: "lrclib:2", title: "Idol", artist: "Kenshi Yonezu" }),
    result({ id: "lrclib:3", title: "Kenshi Yonezu", artist: "Someone" }),
  ]);
  // lrclib:2 khớp cả 3 từ khóa; lrclib:3 khớp 2 từ; lrclib:1 chỉ khớp 1 từ.
  assert.deepEqual(
    ranked.map((item) => item.id),
    ["lrclib:2", "lrclib:3", "lrclib:1"],
  );
});

test("dedupeResults loại trùng theo id, theo tên bài + ca sĩ và theo nguồn", () => {
  const merged = dedupeResults("千本桜", [
    result({ id: "lrclib:1", title: "千本桜", artist: "黒うさP feat. 初音ミク" }),
    result({ id: "lrclib:1", title: "千本桜", artist: "黒うさP feat. 初音ミク" }),
    result({ id: "lrclib:2", title: "千本桜", artist: "Kurousa-P" }),
    // Cùng tên bài với bản LRCLIB đã khớp mạnh → bỏ (cùng bài, khác cách viết ca sĩ).
    result({ id: "vocadb:8394", title: "千本桜", artist: "黒うさP feat. 初音ミク", source: "vocadb" }),
    // Tên bài khác hẳn → giữ.
    result({ id: "vocadb:9", title: "千本桜前線", artist: "別のP feat. 鏡音リン", source: "vocadb" }),
  ]);
  assert.deepEqual(
    merged.map((item) => item.id),
    ["lrclib:1", "lrclib:2", "vocadb:9"],
  );
});

test("parseSongId chỉ chấp nhận id đúng định dạng", () => {
  assert.deepEqual(parseSongId("lrclib:35085038"), { source: "lrclib", id: 35085038 });
  assert.deepEqual(parseSongId("vocadb:8394"), { source: "vocadb", id: 8394 });
  for (const invalid of [
    "",
    "123",
    "lrclib:0",
    "lrclib:-1",
    "lrclib:abc",
    "vocadb:1.5",
    "vocadb:9999999999999999999",
    "jlyric:a061652.l05c79f",
    "jlyric:../../etc/passwd",
    "utanet:1",
  ]) {
    assert.equal(parseSongId(invalid), null, invalid);
  }
});

test("pickJapaneseLyrics chỉ lấy lời gốc tiếng Nhật", () => {
  const lyrics = [
    { translationType: "Romanized", cultureCodes: ["ja"], value: "senbonzakura" },
    { translationType: "Translation", cultureCodes: ["en"], value: "A thousand cherry trees" },
    { translationType: "Original", cultureCodes: ["ja"], value: "千本桜" },
  ];
  assert.equal(pickJapaneseLyrics(lyrics)?.value, "千本桜");
  assert.equal(pickJapaneseLyrics([{ translationType: "Translation", cultureCodes: ["en"], value: "x" }]), null);
  assert.equal(pickJapaneseLyrics([{ translationType: "Original", cultureCodes: ["ja"], value: "  " }]), null);
  assert.equal(pickJapaneseLyrics(null), null);
});

test("normalizeVocaDbLyrics bỏ thẻ HTML và giải mã thực thể", () => {
  assert.equal(normalizeVocaDbLyrics("一行目<br />二行目<br>三行目&amp;四行目"), "一行目\n二行目\n三行目&四行目");
});

/* ---------- Tổng hợp nhiều nguồn (fetch giả lập) ---------- */

type Handler = (url: URL) => Response;

const realFetch = globalThis.fetch;
const calls: string[] = [];
let handler: Handler;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

const lrclibRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  trackName: "インフェルノ",
  artistName: "Eve",
  albumName: "",
  duration: 200,
  plainLyrics: "alpha\nbeta",
  syncedLyrics: null,
  ...overrides,
});

const vocaDbSong = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  name: "インフェルノ",
  defaultName: "インフェルノ",
  artistString: "Someone feat. 初音ミク",
  lengthSeconds: 180,
  lyrics: [{ id: 1, translationType: "Original", cultureCodes: ["ja"], value: "一行目 \n 二行目" }],
  ...overrides,
});

const lrclibQueries = () =>
  calls.filter((href) => href.startsWith("https://lrclib.net")).map((href) => new URL(href).searchParams.get("q"));

beforeEach(() => {
  calls.length = 0;
  process.env.LYRICS_QUERY_DELAY_MS = "0";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href);
    calls.push(href);
    return handler(url);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.LYRICS_QUERY_DELAY_MS;
});

test("searchLyrics thử truy vấn khoan dung khi LRCLIB không khớp đủ từ khóa", async () => {
  handler = (url) => {
    if (url.hostname === "lrclib.net") {
      if (url.searchParams.get("q") === "インフェルノ") {
        return json([
          lrclibRecord({ id: 11, artistName: "Mrs. GREEN APPLE" }),
          lrclibRecord({ id: 10, artistName: "Eve" }),
        ]);
      }
      return json([]);
    }
    if (url.hostname === "vocadb.net") {
      if (url.searchParams.get("query") !== "インフェルノ") return json({ items: [] });
      return json({ items: [vocaDbSong(), vocaDbSong({ id: 6, name: "インフェルノ序曲", defaultName: "インフェルノ序曲" })] });
    }
    throw new Error(`unexpected ${url}`);
  };

  const results = await searchLyrics("Eve インフェルノ");

  // Bài của Eve khớp cả hai từ khóa nên đứng đầu, dù LRCLIB trả về sau.
  assert.equal(results[0].id, "lrclib:10");
  // Bản VocaDB trùng tên bài với bản LRCLIB đã khớp mạnh thì bị loại; bản khác tên được giữ.
  assert.ok(!results.some((item) => item.id === "vocadb:5"));
  assert.ok(results.some((item) => item.id === "vocadb:6"));

  // Truy vấn gốc trước, rồi mới đến truy vấn dự phòng; đã khớp mạnh thì dừng.
  assert.deepEqual(lrclibQueries(), ["Eve インフェルノ", "インフェルノ"]);
  // VocaDB chỉ tìm theo tên bài.
  const vdbCall = calls.find((href) => href.startsWith("https://vocadb.net"));
  assert.equal(new URL(vdbCall!).searchParams.get("query"), "インフェルノ");
});

test("searchLyrics dừng truy vấn dự phòng khi đã có đủ ứng viên", async () => {
  handler = (url) => {
    if (url.hostname === "lrclib.net") {
      if (url.searchParams.get("q") === "Idol") {
        return json(
          Array.from({ length: 6 }, (_, index) =>
            lrclibRecord({ id: 100 + index, trackName: `Idol ${index}`, artistName: `Artist ${index}` }),
          ),
        );
      }
      return json([]);
    }
    if (url.hostname === "vocadb.net") return json({ items: [] });
    throw new Error(`unexpected ${url}`);
  };

  const results = await searchLyrics("Kenshi Yonezu Idol");
  assert.equal(results.length, 6);
  assert.deepEqual(lrclibQueries(), ["Kenshi Yonezu Idol", "Idol"]);
});

test("VocaDB tìm được tên bài nhiều từ và hiển thị tên khớp với từ khóa", async () => {
  handler = (url) => {
    if (url.hostname === "lrclib.net") {
      return json([lrclibRecord({ id: 1, trackName: "For You", artistName: "" })]);
    }
    if (url.hostname === "vocadb.net") {
      assert.equal(url.searchParams.get("query"), "SHIAWASE FOR YOU!");
      return json({
        items: [
          vocaDbSong({
            id: 862431,
            name: "しあわせふぉーゆー！！",
            defaultName: "SHIAWASE FOR YOU!",
            artistString: "いよわ feat. 初音ミク",
            names: [
              { language: "English", value: "HAPPINESS FOR YOU!" },
              { language: "Japanese", value: "しあわせふぉーゆー！！" },
              { language: "Romaji", value: "SHIAWASE FOR YOU!" },
            ],
          }),
        ],
      });
    }
    throw new Error(`unexpected ${url}`);
  };

  const results = await searchLyrics("SHIAWASE FOR YOU!");
  assert.equal(results[0].id, "vocadb:862431");
  assert.equal(results[0].title, "SHIAWASE FOR YOU!");
  assert.equal(results[0].matchText, "しあわせふぉーゆー！！ SHIAWASE FOR YOU! HAPPINESS FOR YOU!");
  // Đã khớp đủ mọi từ khóa nên không cần truy vấn VocaDB thứ hai.
  assert.equal(calls.filter((href) => href.startsWith("https://vocadb.net")).length, 1);
});

test("searchLyrics không chạy truy vấn dự phòng khi đã có kết quả khớp mạnh", async () => {
  handler = (url) =>
    url.hostname === "lrclib.net"
      ? json([lrclibRecord({ id: 1, trackName: "Lemon", artistName: "米津玄師" })])
      : json({ items: [] });

  const results = await searchLyrics("米津玄師 Lemon");
  assert.equal(results.length, 1);
  assert.deepEqual(lrclibQueries(), ["米津玄師 Lemon"]);
});

test("một nguồn lỗi không làm hỏng cả lần tìm kiếm", async () => {
  handler = (url) =>
    url.hostname === "lrclib.net"
      ? json([lrclibRecord({ id: 1, trackName: "Lemon", artistName: "米津玄師" })])
      : json({}, 500);

  const results = await searchLyrics("米津玄師 Lemon");
  assert.deepEqual(
    results.map((item) => item.id),
    ["lrclib:1"],
  );
});

test("LRCLIB lỗi nhưng VocaDB có kết quả thì vẫn trả về kết quả", async () => {
  handler = (url) =>
    url.hostname === "lrclib.net"
      ? json({}, 500)
      : json({ items: [vocaDbSong({ id: 8394, name: "千本桜", artistString: "黒うさP feat. 初音ミク" })] });

  const results = await searchLyrics("千本桜");
  assert.equal(results.length, 1);
  assert.equal(results[0].source, "vocadb");
  assert.equal(results[0].id, "vocadb:8394");
});

test("mọi nguồn đều lỗi thì báo lỗi", async () => {
  handler = () => json({}, 500);
  await assert.rejects(
    searchLyrics("Lemon"),
    (err: unknown) => err instanceof LyricsError && err.code === "LYRICS_UPSTREAM",
  );
});

test("getLyrics điều phối theo tiền tố id", async () => {
  handler = (url) => {
    if (url.hostname === "lrclib.net") {
      return json({
        id: 1,
        trackName: "Lemon",
        artistName: "米津玄師",
        plainLyrics: "夢ならば\nどれほどよかったでしょう",
      });
    }
    if (url.hostname === "vocadb.net") {
      return json(vocaDbSong({ id: 8394, name: "千本桜", artistString: "黒うさP feat. 初音ミク" }));
    }
    throw new Error(`unexpected ${url}`);
  };

  const lemon = await getLyrics("lrclib:1");
  assert.equal(lemon.id, "lrclib:1");
  assert.equal(lemon.source, "lrclib");
  assert.equal(lemon.title, "Lemon");
  assert.equal(lemon.items.length, 2);

  const senbonzakura = await getLyrics("vocadb:8394");
  assert.equal(senbonzakura.id, "vocadb:8394");
  assert.equal(senbonzakura.source, "vocadb");
  assert.equal(senbonzakura.url, "https://vocadb.net/S/8394");
  assert.deepEqual(senbonzakura.items, [
    { type: "line", text: "一行目" },
    { type: "line", text: "二行目" },
  ]);

  await assert.rejects(
    getLyrics("utanet:1"),
    (err: unknown) => err instanceof LyricsError && err.code === "LYRICS_NOT_FOUND",
  );
});

test("getLyrics giữ tên bài người dùng vừa bấm nếu là tên hợp lệ của bài", async () => {
  handler = () =>
    json(
      vocaDbSong({
        id: 862431,
        name: "しあわせふぉーゆー！！",
        defaultName: "SHIAWASE FOR YOU!",
        names: [{ language: "Romaji", value: "SHIAWASE FOR YOU!" }],
      }),
    );

  const preferred = await getLyrics("vocadb:862431", { title: "SHIAWASE FOR YOU!" });
  assert.equal(preferred.title, "SHIAWASE FOR YOU!");

  // Tên không thuộc bài nào → dùng tên tiếng Nhật.
  const madeUp = await getLyrics("vocadb:862431", { title: "Tên bịa ra" });
  assert.equal(madeUp.title, "しあわせふぉーゆー！！");
});

test("getLyrics báo LYRICS_NOT_FOUND khi nguồn trả 404 hoặc không có lời tiếng Nhật", async () => {
  handler = (url) => {
    if (url.pathname.startsWith("/api/get/")) return json({}, 404);
    return json(vocaDbSong({ lyrics: [{ translationType: "Translation", cultureCodes: ["en"], value: "x" }] }));
  };

  await assert.rejects(
    getLyrics("lrclib:1"),
    (err: unknown) => err instanceof LyricsError && err.code === "LYRICS_NOT_FOUND",
  );
  await assert.rejects(
    getLyrics("vocadb:5"),
    (err: unknown) => err instanceof LyricsError && err.code === "LYRICS_NOT_FOUND",
  );
});
