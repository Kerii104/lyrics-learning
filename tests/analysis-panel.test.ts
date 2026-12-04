import "./helpers/dom"; // phải đứng đầu file: react-dom cần window/document ngay khi nạp

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { AnalysisPanel } from "../src/components/AnalysisPanel";
import { getDictionary, type Dict } from "../src/lib/i18n";
import type { AnalysisEntry, LineAnalysis } from "../src/lib/types";

const LINES = ["一行目", "二行目", "三行目"];

function analysisFor(line: string): LineAnalysis {
  return {
    original: line,
    furigana: [{ base: line, reading: "" }],
    kana: "",
    romaji: "",
    literal: `sát nghĩa: ${line}`,
    natural: `nghĩa tự nhiên: ${line}`,
    contextNote: "",
    level: "N5",
    grammar: [],
    vocab: [],
    notes: [],
  };
}

const dict: Dict = getDictionary("vi");

interface Panel {
  container: HTMLElement;
  collapsedButtons(): HTMLButtonElement[];
  cards(): HTMLElement[];
  buttonWithText(text: string): HTMLButtonElement | undefined;
  click(button: HTMLButtonElement): Promise<void>;
  unmount(): Promise<void>;
}

async function renderPanel(entries: AnalysisEntry[], collapsed: number[], onToggleCollapse: (index: number) => void): Promise<Panel> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  await act(async () => {
    root.render(
      createElement(AnalysisPanel, {
        dict,
        language: "vi",
        entries,
        collapsed: new Set(collapsed),
        onToggleCollapse,
        pendingCount: entries.filter((entry) => !entry.analysis).length,
        anyLoading: false,
        meta: null,
        globalError: null,
        showFurigana: true,
        showRomaji: false,
        onToggleFurigana: () => {},
        onToggleRomaji: () => {},
        onAnalyzeAll: () => {},
        onAnalyzeOne: () => {},
        onOpenSettings: () => {},
        songTitle: "Bài thử",
        songArtist: "Ca sĩ",
      }),
    );
  });

  const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>("button"));

  return {
    container,
    collapsedButtons: () => buttons().filter((button) => button.getAttribute("aria-expanded") === "false"),
    cards: () => Array.from(container.querySelectorAll<HTMLElement>("article")),
    buttonWithText: (text) => buttons().find((button) => button.textContent?.includes(text)),
    async click(button) {
      await act(async () => {
        button.click();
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

const analyzedEntry = (index: number): AnalysisEntry => ({
  index,
  text: LINES[index],
  analysis: analysisFor(LINES[index]),
  loading: false,
});

const pendingEntry = (index: number): AnalysisEntry => ({ index, text: LINES[index], loading: false });

afterEach(() => {
  document.body.replaceChildren();
});

test("thẻ đã phân tích đang thu gọn chỉ hiện số thứ tự, câu tiếng Nhật và nghĩa", async () => {
  const panel = await renderPanel([analyzedEntry(0), pendingEntry(1)], [0], () => {});

  const collapsed = panel.collapsedButtons();
  assert.equal(collapsed.length, 1);
  const text = collapsed[0].textContent ?? "";
  assert.match(text, /#1/);
  assert.match(text, /一行目/);
  assert.match(text, /nghĩa tự nhiên: 一行目/);
  assert.doesNotMatch(text, /sát nghĩa/, "thẻ thu gọn không hiện phần phân tích chi tiết");

  assert.equal(panel.cards().length, 0, "thẻ thu gọn không dựng thẻ phân tích đầy đủ");
  assert.ok(panel.container.textContent?.includes(dict.analysis.pending), "câu chưa dịch vẫn hiện thẻ chờ");

  await panel.unmount();
});

test("bấm vào thẻ thu gọn thì mở lại phân tích của đúng câu đó", async () => {
  const toggled: number[] = [];
  const panel = await renderPanel([analyzedEntry(0), analyzedEntry(1)], [0, 1], (index) => toggled.push(index));

  await panel.click(panel.collapsedButtons()[1]);
  assert.deepEqual(toggled, [1]);

  await panel.unmount();
});

test("thẻ đang mở có nút Thu gọn, bấm thì thu gọn đúng câu đó", async () => {
  const toggled: number[] = [];
  const panel = await renderPanel([analyzedEntry(0), analyzedEntry(1)], [1], (index) => toggled.push(index));

  assert.equal(panel.collapsedButtons().length, 1);
  assert.equal(panel.cards().length, 1, "chỉ câu 1 hiện thẻ đầy đủ");
  assert.match(panel.cards()[0].textContent ?? "", /#1/);

  const collapse = panel.buttonWithText(dict.analysis.collapse);
  assert.ok(collapse, "thẻ đang mở phải có nút Thu gọn");
  await panel.click(collapse);
  assert.deepEqual(toggled, [0]);

  await panel.unmount();
});

test("câu chưa dịch không bị thu gọn dù có trong tập đang thu gọn", async () => {
  const panel = await renderPanel([pendingEntry(0)], [0], () => {});
  assert.equal(panel.collapsedButtons().length, 0);
  assert.ok(panel.container.textContent?.includes(dict.analysis.pending));
  await panel.unmount();
});
