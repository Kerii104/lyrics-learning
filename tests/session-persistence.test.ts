import "./helpers/dom"; // phải đứng đầu file: cần window/sessionStorage/history của jsdom

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { clearSession, readSession, writeSession } from "../src/lib/client/session-store";
import { readSongFromSearch, writeSongToUrl } from "../src/lib/client/song-url";
import type { LineAnalysis, Song } from "../src/lib/types";

const SONG: Song = {
  id: "lrclib:1",
  title: "Bài thử",
  artist: "Ca sĩ",
  source: "lrclib",
  items: [{ type: "line", text: "一行目" }],
};

const ANALYSIS = {
  original: "一行目",
  furigana: [],
  kana: "",
  romaji: "",
  literal: "",
  natural: "",
  contextNote: "",
  level: "N5",
  grammar: [],
  vocab: [],
  notes: [],
} as LineAnalysis;

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

/* ---------- Thanh địa chỉ ---------- */

test("readSongFromSearch: nhận id hợp lệ, có hoặc không có title", () => {
  assert.deepEqual(readSongFromSearch("?song=lrclib%3A123&title=abc"), { id: "lrclib:123", title: "abc" });
  // Dấu ":" để nguyên trong thanh địa chỉ cũng đọc được.
  assert.deepEqual(readSongFromSearch("?song=lrclib:123"), { id: "lrclib:123", title: undefined });
  assert.deepEqual(readSongFromSearch("?song=vocadb%3A8394"), { id: "vocadb:8394", title: undefined });
});

test("readSongFromSearch: bỏ qua id thiếu hoặc không hợp lệ", () => {
  assert.equal(readSongFromSearch(""), null);
  assert.equal(readSongFromSearch("?q=abc"), null);
  assert.equal(readSongFromSearch("?song=foo"), null);
  assert.equal(readSongFromSearch("?song=lrclib%3A0"), null);
  assert.equal(readSongFromSearch("?song=lrclib%3A12a"), null);
});

test("writeSongToUrl: ghi và xóa tham số song, giữ nguyên tham số khác và hash", () => {
  window.history.replaceState(null, "", "/?q=abc#top");
  writeSongToUrl("lrclib:123", "千本桜");
  assert.equal(window.location.pathname, "/");
  assert.equal(window.location.hash, "#top");
  const params = new URLSearchParams(window.location.search);
  assert.equal(params.get("q"), "abc");
  assert.equal(params.get("song"), "lrclib:123");
  assert.equal(params.get("title"), "千本桜");
  assert.ok(window.location.search.includes("song=lrclib:123"), window.location.search);

  writeSongToUrl(null);
  const after = new URLSearchParams(window.location.search);
  assert.equal(after.get("q"), "abc");
  assert.equal(after.get("song"), null);
  assert.equal(after.get("title"), null);
  assert.equal(window.location.hash, "#top");
});

test("writeSongToUrl: không đụng thanh địa chỉ khi đã đúng", () => {
  let calls = 0;
  const original = window.history.replaceState;
  window.history.replaceState = function replaceState(this: History, ...args: Parameters<History["replaceState"]>) {
    calls += 1;
    return original.apply(this, args);
  };
  try {
    writeSongToUrl("lrclib:1", "Bài thử");
    writeSongToUrl("lrclib:1", "Bài thử");
    assert.equal(calls, 1);
  } finally {
    window.history.replaceState = original;
  }
});

/* ---------- Bản lưu phiên ---------- */

test("session-store: ghi rồi đọc lại đúng nội dung, xóa thì không còn", () => {
  writeSession({ song: SONG, selected: [0, 2], results: { "vi:0": ANALYSIS }, collapsed: ["vi:2"] });
  const snapshot = readSession();
  assert.ok(snapshot);
  assert.equal(snapshot.version, 1);
  assert.deepEqual(snapshot.song, SONG);
  assert.deepEqual(snapshot.selected, [0, 2]);
  assert.deepEqual(snapshot.results["vi:0"], ANALYSIS);
  assert.deepEqual(snapshot.collapsed, ["vi:2"]);

  clearSession();
  assert.equal(readSession(), null);
});

test("session-store: bản lưu hỏng, sai phiên bản hoặc sai kiểu thì trả về null", () => {
  assert.equal(readSession(), null);

  window.sessionStorage.setItem("uk-session", "{oops");
  assert.equal(readSession(), null);

  window.sessionStorage.setItem(
    "uk-session",
    JSON.stringify({ version: 99, song: null, selected: [], results: {}, collapsed: [] }),
  );
  assert.equal(readSession(), null);

  window.sessionStorage.setItem(
    "uk-session",
    JSON.stringify({ version: 1, song: { id: "lrclib:1" }, selected: [], results: {}, collapsed: [] }),
  );
  assert.equal(readSession(), null);

  window.sessionStorage.setItem(
    "uk-session",
    JSON.stringify({ version: 1, song: null, selected: "x", results: {}, collapsed: [] }),
  );
  assert.equal(readSession(), null);
});

test("session-store: bộ nhớ đầy thì không ném lỗi", () => {
  const original = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => {
    throw new window.DOMException("full", "QuotaExceededError");
  };
  try {
    assert.doesNotThrow(() => writeSession({ song: SONG, selected: [], results: {}, collapsed: [] }));
  } finally {
    window.Storage.prototype.setItem = original;
  }
});
