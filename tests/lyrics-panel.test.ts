import "./helpers/dom"; // phải đứng đầu file: react-dom cần window/document ngay khi nạp

import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { LyricsPanel } from "../src/components/LyricsPanel";
import { getDictionary, type Dict } from "../src/lib/i18n";
import type { Song } from "../src/lib/types";

const LINES = ["一行目", "二行目", "三行目", "四行目", "五行目"];

const SONG: Song = {
  id: "lrclib:1",
  title: "Bài thử",
  artist: "Ca sĩ",
  source: "lrclib",
  items: [
    { type: "line", text: LINES[0] },
    { type: "section", text: "Verse" }, // nhãn đoạn nằm giữa các dòng đã dịch
    { type: "line", text: LINES[1] },
    { type: "line", text: LINES[2] },
    { type: "line", text: LINES[3] },
    { type: "line", text: LINES[4] },
  ],
};

const dict: Dict = getDictionary("vi");

interface Panel {
  lineTexts(): string[];
  foldButtons(): HTMLButtonElement[];
  toggleButton(): HTMLButtonElement;
  hasSection(): boolean;
  click(button: HTMLButtonElement): Promise<void>;
  rerender(analyzed: number[], song?: Song): Promise<void>;
  unmount(): Promise<void>;
}

async function renderPanel(analyzed: number[], song: Song = SONG): Promise<Panel> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  const render = (nextAnalyzed: number[], nextSong: Song) =>
    act(async () => {
      root.render(
        createElement(LyricsPanel, {
          dict,
          song: nextSong,
          lines: LINES,
          selected: nextAnalyzed,
          analyzed: new Set(nextAnalyzed),
          pendingCount: 0,
          anyLoading: false,
          onToggle: () => {},
          onSelectAll: () => {},
          onClear: () => {},
          onAnalyzeOne: () => {},
          onAnalyzeSelected: () => {},
          onBack: () => {},
        }),
      );
    });

  await render(analyzed, song);

  const buttons = (selector: string) =>
    Array.from(container.querySelectorAll<HTMLButtonElement>(selector));

  return {
    lineTexts: () => buttons("ul li button[aria-pressed] span.font-jp").map((span) => span.textContent ?? ""),
    foldButtons: () => buttons("ul li button[aria-expanded]"),
    toggleButton: () => {
      const button = buttons("button[aria-pressed]").find((item) =>
        item.textContent?.includes(dict.lyrics.collapseAnalyzed),
      );
      assert.ok(button, "không tìm thấy nút Thu gọn câu đã dịch");
      return button;
    },
    hasSection: () =>
      Array.from(container.querySelectorAll("ul li")).some((li) => li.textContent === "Verse"),
    async click(button) {
      await act(async () => {
        button.click();
      });
    },
    rerender: (nextAnalyzed, nextSong = SONG) => render(nextAnalyzed, nextSong),
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  document.body.replaceChildren();
});

test("mặc định: hiện đủ các dòng, không có hàng thu gọn", async () => {
  const panel = await renderPanel([0, 1, 2]);
  assert.deepEqual(panel.lineTexts(), LINES);
  assert.equal(panel.foldButtons().length, 0);
  assert.equal(panel.hasSection(), true);
  assert.equal(panel.toggleButton().getAttribute("aria-pressed"), "false");
  await panel.unmount();
});

test("bật Thu gọn: các dòng đã dịch liền kề gộp thành một hàng, bấm để mở lại", async () => {
  const panel = await renderPanel([0, 1, 2]);
  await panel.click(panel.toggleButton());
  assert.equal(panel.toggleButton().getAttribute("aria-pressed"), "true");

  const folds = panel.foldButtons();
  assert.equal(folds.length, 1);
  assert.equal(folds[0].getAttribute("aria-expanded"), "false");
  assert.match(folds[0].textContent ?? "", /Đã dịch câu 1–3/);
  assert.match(folds[0].textContent ?? "", /3 dòng/);
  assert.deepEqual(panel.lineTexts(), ["四行目", "五行目"]);
  assert.equal(panel.hasSection(), false, "nhãn đoạn nằm trong khoảng đã dịch cũng bị ẩn");

  // Bấm vào hàng tiêu đề: mở lại đủ các dòng.
  await panel.click(folds[0]);
  assert.equal(panel.foldButtons()[0].getAttribute("aria-expanded"), "true");
  assert.deepEqual(panel.lineTexts(), LINES);
  assert.equal(panel.hasSection(), true);

  // Bấm lần nữa: thu gọn lại.
  await panel.click(panel.foldButtons()[0]);
  assert.deepEqual(panel.lineTexts(), ["四行目", "五行目"]);

  // Tắt hẳn: không còn hàng tiêu đề.
  await panel.click(panel.toggleButton());
  assert.equal(panel.toggleButton().getAttribute("aria-pressed"), "false");
  assert.equal(panel.foldButtons().length, 0);
  assert.deepEqual(panel.lineTexts(), LINES);
  await panel.unmount();
});

test("nhiều khoảng: mở một khoảng không ảnh hưởng khoảng khác", async () => {
  const panel = await renderPanel([0, 1, 3]);
  await panel.click(panel.toggleButton());

  const folds = panel.foldButtons();
  assert.equal(folds.length, 2);
  assert.match(folds[0].textContent ?? "", /Đã dịch câu 1–2/);
  assert.match(folds[1].textContent ?? "", /Đã dịch câu 4/);
  assert.deepEqual(panel.lineTexts(), ["三行目", "五行目"]);

  await panel.click(folds[0]);
  assert.equal(panel.foldButtons()[0].getAttribute("aria-expanded"), "true");
  assert.equal(panel.foldButtons()[1].getAttribute("aria-expanded"), "false");
  assert.deepEqual(panel.lineTexts(), ["一行目", "二行目", "三行目", "五行目"]);
  await panel.unmount();
});

test("chưa có dòng nào đã dịch: bật Thu gọn vẫn hiện đủ các dòng", async () => {
  const panel = await renderPanel([]);
  await panel.click(panel.toggleButton());
  assert.equal(panel.foldButtons().length, 0);
  assert.deepEqual(panel.lineTexts(), LINES);
  await panel.unmount();
});

test("tùy chọn Thu gọn được ghi nhớ qua các lần mở lại", async () => {
  const first = await renderPanel([0, 1]);
  await first.click(first.toggleButton());
  await first.unmount();

  const second = await renderPanel([0, 1]);
  assert.equal(second.toggleButton().getAttribute("aria-pressed"), "true");
  assert.equal(second.foldButtons().length, 1);
  await second.unmount();
});

test("đổi sang bài khác: khoảng đang mở trở lại thu gọn", async () => {
  const panel = await renderPanel([0, 1]);
  await panel.click(panel.toggleButton());
  await panel.click(panel.foldButtons()[0]);
  assert.equal(panel.foldButtons()[0].getAttribute("aria-expanded"), "true");

  await panel.rerender([0], { ...SONG, id: "lrclib:2", title: "Bài khác" });
  assert.equal(panel.foldButtons().length, 1);
  assert.equal(panel.foldButtons()[0].getAttribute("aria-expanded"), "false");
  assert.deepEqual(panel.lineTexts(), ["二行目", "三行目", "四行目", "五行目"]);
  await panel.unmount();
});
