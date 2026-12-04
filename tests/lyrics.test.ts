import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanTrack } from "../src/lib/lyrics/clean";
import { getLyricLines, parseLyrics, stripLrcTimestamps } from "../src/lib/lyrics/parse";

test("parseLyrics phân loại dòng lyric, nhãn đoạn và dòng ghi công", () => {
  const raw = [
    "[ti:Lemon]",
    "[Verse 1]",
    "夢ならば",
    "どれほどよかったでしょう",
    "",
    "作詞：米津玄師",
    "[Chorus]",
    "ああ レモン",
    "♪♪",
    "---",
  ].join("\n");

  assert.deepEqual(parseLyrics(raw), [
    { type: "section", text: "Verse 1" },
    { type: "line", text: "夢ならば" },
    { type: "line", text: "どれほどよかったでしょう" },
    { type: "credit", text: "作詞：米津玄師" },
    { type: "section", text: "Chorus" },
    { type: "line", text: "ああ レモン" },
  ]);

  assert.deepEqual(getLyricLines(parseLyrics(raw)), ["夢ならば", "どれほどよかったでしょう", "ああ レモン"]);
});

test("parseLyrics bỏ dấu thời gian LRC và chuẩn hóa CRLF", () => {
  assert.equal(stripLrcTimestamps("[00:12.34] 君の名は。"), "君の名は。");
  assert.deepEqual(parseLyrics("[00:01.00] 君の名は。\r\n[00:05.50] まだ見ぬ景色を"), [
    { type: "line", text: "君の名は。" },
    { type: "line", text: "まだ見ぬ景色を" },
  ]);
});

test("parseLyrics loại bỏ dòng chỉ gồm ký hiệu và thẻ metadata", () => {
  assert.deepEqual(parseLyrics("[ar:Artist]\n[offset:0]\n…\n===\n君"), [{ type: "line", text: "君" }]);
});

test("cleanTrack tách tên bài và ca sĩ từ metadata lộn xộn", () => {
  assert.deepEqual(cleanTrack("米津玄師  MV「Lemon」", "米津玄師  MV「Lemon」"), {
    title: "Lemon",
    artist: "米津玄師",
  });
  assert.deepEqual(cleanTrack("YOASOBI「アイドル」 Official Music Video", "YOASOBI「アイドル」 Official Music Video"), {
    title: "アイドル",
    artist: "YOASOBI",
  });
  assert.deepEqual(cleanTrack("残酷な天使のテーゼ", "高橋洋子"), {
    title: "残酷な天使のテーゼ",
    artist: "高橋洋子",
  });
  assert.deepEqual(cleanTrack("Shape of You", "Ed Sheeran"), { title: "Shape of You", artist: "Ed Sheeran" });
});

test("cleanTrack xử lý dạng 'Ca sĩ - Tên bài' và số thứ tự đầu đề", () => {
  assert.deepEqual(cleanTrack("米津玄師  Kenshi Yonezu  - Lemon", "米津玄師"), {
    title: "Lemon",
    artist: "米津玄師",
  });
  assert.deepEqual(cleanTrack("米津玄師/未知/米津玄師 - Lemon", "米津玄師"), {
    title: "Lemon",
    artist: "米津玄師",
  });
  assert.deepEqual(cleanTrack("Lemon - 米津玄師", "米津玄師"), { title: "Lemon", artist: "米津玄師" });
  assert.deepEqual(cleanTrack("1. Lemon", "米津玄師"), { title: "Lemon", artist: "米津玄師" });
  assert.deepEqual(cleanTrack("First Love (lyrics)", "Hikaru Utada"), {
    title: "First Love",
    artist: "Hikaru Utada",
  });
});

test("cleanTrack không phá hỏng tên bài thật", () => {
  assert.deepEqual(cleanTrack("Hero - 10th Anniversary Mix", "Artist"), {
    title: "Hero - 10th Anniversary Mix",
    artist: "Artist",
  });
  assert.deepEqual(cleanTrack("Full Moon", "Artist"), { title: "Full Moon", artist: "Artist" });
});
