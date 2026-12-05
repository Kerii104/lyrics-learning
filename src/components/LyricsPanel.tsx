"use client";

import { ArrowLeft, Check, Sparkles } from "lucide-react";

import { Spinner } from "@/components/ui";
import { formatDuration } from "@/lib/format";
import { format, sourceLabel, type Dict } from "@/lib/i18n";
import type { Song } from "@/lib/types";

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

  return (
    <section className="stage-panel flex h-full min-h-0 flex-col">
      <header className="border-b border-line px-3 py-3 sm:px-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {dict.lyrics.back}
        </button>
        <div className="mt-2 flex items-center gap-3">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-full bg-[conic-gradient(var(--teal),var(--surface-2),var(--pink),var(--surface-2),var(--teal))]"
            aria-hidden
          >
            <span className="grid size-5 place-items-center rounded-full bg-panel">
              <span className="size-1.5 rounded-full bg-teal" />
            </span>
          </span>
          <div className="min-w-0 flex-1">
        <h2 className="truncate font-jp text-base font-semibold sm:text-lg">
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
          </div>
        </div>
        {lines.length > 0 ? (
          <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal to-pink transition-[width] duration-500"
                style={{ width: `${(analyzed.size / lines.length) * 100}%` }}
              />
            </div>
            <span className="font-mono" title={dict.lyrics.analyzed}>
              {analyzed.size}/{lines.length}
            </span>
          </div>
        ) : null}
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
        {pendingCount > 0 ? (
          <button
            type="button"
            onClick={onAnalyzeSelected}
            disabled={anyLoading}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg btn-primary px-2.5 py-1 font-semibold disabled:opacity-50"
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
            {song.items.map((item, itemIndex) => {
              if (item.type === "section") {
                return (
                  <li
                    key={itemIndex}
                    className="px-2 pt-3 pb-1 text-[11px] font-semibold tracking-widest text-muted uppercase"
                  >
                    {item.text}
                  </li>
                );
              }
              if (item.type === "credit") {
                return (
                  <li key={itemIndex} className="px-2 py-1 font-jp text-xs text-muted/75">
                    {item.text}
                  </li>
                );
              }

              const index = itemToLine[itemIndex];
              const isSelected = selectedSet.has(index);
              const isAnalyzed = analyzed.has(index);

              return (
                <li
                  key={itemIndex}
                  data-analyzed={isAnalyzed || undefined}
                  className={`group flex items-start gap-1 rounded-lg border-l-2 pr-1 transition-colors ${
                    isAnalyzed ? "border-ok" : "border-transparent"
                  } ${
                    isSelected
                      ? "bg-accent-soft ring-1 ring-accent/30"
                      : isAnalyzed
                        ? "bg-ok/10 hover:bg-ok/15"
                        : "hover:bg-surface-2"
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
