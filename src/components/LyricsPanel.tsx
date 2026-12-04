"use client";

import { ArrowLeft, Check, ChevronDown, ChevronRight, FoldVertical, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

import { Spinner } from "@/components/ui";
import { analyzedRuns, type LineRun } from "@/lib/client/selection";
import { useLocalStorage } from "@/lib/client/use-local-storage";
import { formatDuration } from "@/lib/format";
import { format, sourceLabel, type Dict } from "@/lib/i18n";
import type { Song } from "@/lib/types";

/** Tùy chọn "thu gọn các câu đã dịch" được ghi nhớ giữa các bài và các lần mở trang. */
const COLLAPSE_KEY = "uk-collapse-analyzed";

const NO_RUNS: ReadonlySet<number> = new Set();

/** Các khoảng đã dịch mà người dùng bấm mở ra, gắn với bài hát đang mở. */
interface ExpandedState {
  song: Song;
  /** Theo chỉ số dòng đầu khoảng. */
  runs: ReadonlySet<number>;
}

interface Props {
  dict: Dict;
  song: Song;
  lines: string[];
  selected: number[];
  /** Các dòng đã có phân tích ở ngôn ngữ đang chọn. */
  analyzed: Set<number>;
  pendingCount: number;
  anyLoading: boolean;
  onToggle: (index: number, shiftKey: boolean) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onAnalyzeOne: (index: number) => void;
  onAnalyzeSelected: () => void;
  onBack: () => void;
}

type Row =
  | { kind: "item"; itemIndex: number }
  | { kind: "fold"; run: LineRun; collapsed: boolean };

/**
 * Dựng danh sách hàng hiển thị khi đang bật "thu gọn câu đã dịch": mỗi khoảng dòng đã dịch
 * liền kề có một hàng tiêu đề (bấm để mở / thu gọn). Khi khoảng đang thu gọn thì các dòng
 * bên trong bị ẩn, kể cả nhãn đoạn hay dòng ghi công nằm giữa hai dòng của khoảng đó.
 */
function buildRows(
  items: Song["items"],
  itemToLine: number[],
  runOf: ReadonlyMap<number, LineRun>,
  isCollapsed: (start: number) => boolean,
): Row[] {
  const rows: Row[] = [];
  let run: LineRun | null = null;
  let afterRun = false;

  items.forEach((item, itemIndex) => {
    if (item.type === "line") {
      const index = itemToLine[itemIndex];
      run = runOf.get(index) ?? null;
      afterRun = run !== null && index === run.end;
      if (run) {
        if (index === run.start) {
          rows.push({ kind: "fold", run, collapsed: isCollapsed(run.start) });
        }
        if (isCollapsed(run.start)) return;
      }
    } else if (run && !afterRun && isCollapsed(run.start)) {
      return;
    }
    rows.push({ kind: "item", itemIndex });
  });

  return rows;
}

export function LyricsPanel({
  dict,
  song,
  lines,
  selected,
  analyzed,
  pendingCount,
  anyLoading,
  onToggle,
  onSelectAll,
  onClear,
  onAnalyzeOne,
  onAnalyzeSelected,
  onBack,
}: Props) {
  const selectedSet = new Set(selected);
  const [collapseRaw, setCollapseRaw] = useLocalStorage(COLLAPSE_KEY, "0");
  const collapseEnabled = collapseRaw === "1";
  /** Các khoảng đã dịch mà người dùng bấm mở ra (theo chỉ số dòng đầu khoảng). */
  const [expanded, setExpanded] = useState<ExpandedState>(() => ({ song, runs: new Set() }));
  // Đổi sang bài khác thì mọi khoảng trở lại trạng thái thu gọn (không cần effect).
  const expandedRuns = expanded.song === song ? expanded.runs : NO_RUNS;

  // Ánh xạ vị trí trong `song.items` → chỉ số dòng chọn được (bỏ qua nhãn đoạn/ghi công).
  const itemToLine: number[] = [];
  let lineCount = 0;
  for (const item of song.items) {
    if (item.type === "line") {
      itemToLine.push(lineCount);
      lineCount += 1;
    } else {
      itemToLine.push(-1);
    }
  }

  const runs = useMemo(() => analyzedRuns(lines.length, analyzed), [lines.length, analyzed]);

  const runOf = useMemo(() => {
    const map = new Map<number, LineRun>();
    for (const run of runs) {
      for (let index = run.start; index <= run.end; index += 1) map.set(index, run);
    }
    return map;
  }, [runs]);

  const rows: Row[] = collapseEnabled
    ? buildRows(song.items, itemToLine, runOf, (start) => !expandedRuns.has(start))
    : song.items.map((_, itemIndex) => ({ kind: "item" as const, itemIndex }));

  const toggleCollapse = () => {
    setCollapseRaw(collapseEnabled ? "0" : "1");
    setExpanded({ song, runs: new Set() });
  };

  const toggleRun = (start: number) => {
    setExpanded((prev) => {
      const next = new Set(prev.song === song ? prev.runs : NO_RUNS);
      if (next.has(start)) next.delete(start);
      else next.add(start);
      return { song, runs: next };
    });
  };

  return (
    <section className="flex h-full min-h-0 flex-col rounded-2xl border border-line bg-panel">
      <header className="border-b border-line px-3 py-3 sm:px-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {dict.lyrics.back}
        </button>
        <h2 className="mt-1.5 truncate font-jp text-base font-semibold sm:text-lg">
          {song.title || dict.search.unknownArtist}
        </h2>
        <p className="mt-0.5 truncate text-xs text-muted">
          {song.artist || dict.search.unknownArtist}
          {song.album ? ` · ${song.album}` : ""}
          {song.duration ? ` · ${formatDuration(song.duration)}` : ""} · {format(dict.lyrics.lines, { n: lines.length })} ·{" "}
          {song.url ? (
            <a
              href={song.url}
              target="_blank"
              rel="noreferrer noopener"
              className="underline decoration-dotted underline-offset-2 transition-colors hover:text-fg"
            >
              {sourceLabel(dict, song.source)}
            </a>
          ) : (
            sourceLabel(dict, song.source)
          )}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2 text-xs">
        <button
          type="button"
          onClick={onSelectAll}
          disabled={lines.length === 0}
          className="rounded-lg bg-surface-2 px-2 py-1 font-medium text-fg-soft transition-colors hover:text-fg disabled:opacity-50"
        >
          {dict.lyrics.selectAll}
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={selected.length === 0}
          className="rounded-lg bg-surface-2 px-2 py-1 font-medium text-fg-soft transition-colors hover:text-fg disabled:opacity-50"
        >
          {dict.lyrics.clear}
        </button>
        <span className="text-muted">{format(dict.lyrics.selected, { n: selected.length })}</span>
        <button
          type="button"
          aria-pressed={collapseEnabled}
          onClick={toggleCollapse}
          title={dict.lyrics.collapseAnalyzed}
          className={`ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-colors ${
            collapseEnabled
              ? "bg-accent-soft text-accent"
              : "bg-surface-2 text-fg-soft hover:text-fg"
          }`}
        >
          <FoldVertical className="size-3.5" aria-hidden />
          {dict.lyrics.collapseAnalyzed}
        </button>
        {pendingCount > 0 ? (
          <button
            type="button"
            onClick={onAnalyzeSelected}
            disabled={anyLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {anyLoading ? <Spinner className="size-3.5" /> : <Sparkles className="size-3.5" aria-hidden />}
            {format(dict.analysis.analyze, { n: pendingCount })}
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {lines.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted">{dict.lyrics.empty}</p>
        ) : (
          <ul className="space-y-0.5">
            {rows.map((row) => {
              if (row.kind === "fold") {
                const { run, collapsed } = row;
                return (
                  <li key={`fold-${run.start}`}>
                    <button
                      type="button"
                      aria-expanded={!collapsed}
                      onClick={() => toggleRun(run.start)}
                      title={collapsed ? dict.lyrics.expandRun : dict.lyrics.collapseRun}
                      className="flex w-full items-center gap-1.5 rounded-lg bg-surface-2/70 px-2 py-1 text-left text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                    >
                      {collapsed ? (
                        <ChevronRight className="size-3.5 shrink-0" aria-hidden />
                      ) : (
                        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
                      )}
                      <span className="truncate">
                        {run.start === run.end
                          ? format(dict.lyrics.translatedSingle, { n: run.start + 1 })
                          : format(dict.lyrics.translatedRange, { from: run.start + 1, to: run.end + 1 })}
                      </span>
                      <span className="ml-auto shrink-0 text-[11px] text-muted/80">
                        {run.start === run.end
                          ? dict.lyrics.foldOneLine
                          : format(dict.lyrics.lines, { n: run.end - run.start + 1 })}
                      </span>
                    </button>
                  </li>
                );
              }

              const item = song.items[row.itemIndex];
              if (item.type === "section") {
                return (
                  <li
                    key={row.itemIndex}
                    className="px-2 pt-3 pb-1 text-[11px] font-semibold tracking-widest text-muted uppercase"
                  >
                    {item.text}
                  </li>
                );
              }
              if (item.type === "credit") {
                return (
                  <li key={row.itemIndex} className="px-2 py-1 font-jp text-xs text-muted/75">
                    {item.text}
                  </li>
                );
              }

              const index = itemToLine[row.itemIndex];
              const isSelected = selectedSet.has(index);
              const isAnalyzed = analyzed.has(index);

              return (
                <li
                  key={row.itemIndex}
                  className={`group flex items-start gap-1 rounded-lg pr-1 transition-colors ${
                    isSelected ? "bg-accent-soft ring-1 ring-accent/30" : "hover:bg-surface-2"
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={(event) => onToggle(index, event.shiftKey)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-2 py-1.5 text-left"
                  >
                    <span className="w-6 shrink-0 pt-[0.3rem] text-right font-mono text-[10px] text-muted/70">
                      {index + 1}
                    </span>
                    <span
                      className={`mt-[0.3rem] grid size-4 shrink-0 place-items-center rounded border transition-colors ${
                        isSelected ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface"
                      }`}
                      aria-hidden
                    >
                      {isSelected ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    <span className="font-jp text-[16px] leading-7">{item.text}</span>
                  </button>

                  {isAnalyzed ? (
                    <span
                      className="mt-[0.75rem] size-1.5 shrink-0 rounded-full bg-ok"
                      title={dict.lyrics.analyzed}
                    />
                  ) : null}

                  <button
                    type="button"
                    onClick={() => onAnalyzeOne(index)}
                    title={dict.lyrics.analyzeLine}
                    aria-label={dict.lyrics.analyzeLine}
                    className="mt-[0.3rem] grid size-7 shrink-0 place-items-center rounded-md text-muted opacity-70 transition-opacity group-hover:opacity-100 hover:bg-surface hover:text-accent focus-visible:opacity-100 sm:opacity-0"
                  >
                    <Sparkles className="size-3.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 px-2 pb-1 text-[11px] text-muted/80">{dict.lyrics.hint}</p>
      </div>
    </section>
  );
}
