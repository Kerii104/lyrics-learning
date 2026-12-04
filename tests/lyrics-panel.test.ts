import "./helpers/dom"; // phải đứng đầu file: react-dom cần window/document ngay khi nạp

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { LyricsPanel } from "../src/components/LyricsPanel";
import { getDictionary, type Dict } from "../src/lib/i18n";
import type { Song } from "../src/lib/types";

const LINES = ["一行目", "二行目", "三行目"];

const SONG: Song = {
  id: "lrclib:1",
  title: "Bài thử",
  artist: "Ca sĩ",
  source: "lrclib",
  items: [
    { type: "line", text: LINES[0] },
    { type: "section", text: "Verse" },
    { type: "line", text: LINES[1] },
    { type: "credit", text: "作詞: テスト" },
    { type: "line", text: LINES[2] },
  ],
};

const dict: Dict = getDictionary("vi");

interface Panel {
  lineRows(): HTMLLIElement[];
  lineTexts(): string[];
  buttons(): HTMLButtonElement[];
  click(button: HTMLButtonElement, shiftKey?: boolean): Promise<void>;
  unmount(): Promise<void>;
}

async function renderPanel(selected: number[] = [], analyzed: number[] = []): Promise<Panel> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  await act(async () => {
    root.render(
      createElement(LyricsPanel, {
        dict,
        song: SONG,
        lines: LINES,
        selected,
        analyzed: new Set(analyzed),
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

  const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>("button"));

  return {
    lineRows: () => Array.from(container.querySelectorAll<HTMLLIElement>("ul li:has(> button[aria-pressed])")),
    lineTexts: () =>
      Array.from(container.querySelectorAll<HTMLSpanElement>("ul li button[aria-pressed] span.font-jp")).map(
        (span) => span.textContent ?? "",
      ),
    buttons,
    async click(button, shiftKey = false) {
      await act(async () => {
        button.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey }));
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

afterEach(() => {
  document.body.replaceChildren();
});

test("hiện đủ các dòng, nhãn đoạn và dòng ghi công; không còn nút thu gọn", async () => {
  const panel = await renderPanel();
  assert.deepEqual(panel.lineTexts(), LINES);
  const texts = Array.from(document.querySelectorAll("ul li")).map((li) => li.textContent ?? "");
  assert.ok(texts.includes("Verse"));
  assert.ok(texts.includes("作詞: テスト"));
  assert.equal(
    panel.buttons().some((button) => button.textContent?.includes("Thu gọn")),
    false,
  );
  await panel.unmount();
});

test("câu đã dịch được tô nền xanh và có viền trái, câu chưa dịch thì không", async () => {
  const panel = await renderPanel([], [1]);
  const [first, second, third] = panel.lineRows();

  assert.equal(second.dataset.analyzed, "true");
  assert.match(second.className, /border-ok/);
  assert.match(second.className, /bg-ok\/10/);

  for (const row of [first, third]) {
    assert.equal(row.dataset.analyzed, undefined);
    assert.match(row.className, /border-transparent/);
    assert.doesNotMatch(row.className, /bg-ok/);
  }
  await panel.unmount();
});

test("câu đã dịch đang được chọn vẫn được đánh dấu", async () => {
  const panel = await renderPanel([1], [1]);
  const row = panel.lineRows()[1];
  const toggle = row.querySelector<HTMLButtonElement>("button[aria-pressed]");

  assert.equal(toggle?.getAttribute("aria-pressed"), "true");
  assert.equal(row.dataset.analyzed, "true");
  assert.match(row.className, /border-ok/);
  assert.match(row.className, /bg-accent-soft/);
  await panel.unmount();
});

test("bấm vào một dòng gọi onToggle với chỉ số dòng và phím Shift", async () => {
  const calls: Array<[number, boolean]> = [];
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(LyricsPanel, {
        dict,
        song: SONG,
        lines: LINES,
        selected: [],
        analyzed: new Set<number>(),
        pendingCount: 0,
        anyLoading: false,
        onToggle: (index: number, shiftKey: boolean) => calls.push([index, shiftKey]),
        onSelectAll: () => {},
        onClear: () => {},
        onAnalyzeOne: () => {},
        onAnalyzeSelected: () => {},
        onBack: () => {},
      }),
    );
  });

  const toggles = Array.from(container.querySelectorAll<HTMLButtonElement>("ul li button[aria-pressed]"));
  assert.equal(toggles.length, 3);
  await act(async () => {
    toggles[2].dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    toggles[1].dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
  });
  assert.deepEqual(calls, [
    [2, false],
    [1, true],
  ]);

  await act(async () => {
    root.unmount();
  });
  container.remove();
});
