"use client";

import { Check, ChevronRight, Copy, Sparkles } from "lucide-react";
import { useState } from "react";

import { AnalysisCard } from "@/components/AnalysisCard";
import { Equalizer, ErrorNotice, Skeleton, Spinner } from "@/components/ui";
import { analysisToMarkdown, copyText } from "@/lib/format";
import { format, translateError, type Dict } from "@/lib/i18n";
import type { AnalysisEntry, AnalyzeMeta, Language, LineAnalysis } from "@/lib/types";

interface Props {
  dict: Dict;
  language: Language;
  entries: AnalysisEntry[];
  /** Các dòng có thẻ phân tích đang được thu gọn. */
  collapsed: ReadonlySet<number>;
  /** Bật/tắt thu gọn thẻ phân tích của một dòng. */
  onToggleCollapse: (index: number) => void;
  /** Số câu đã chọn nhưng chưa có phân tích (và không đang tải). */
  pendingCount: number;
  anyLoading: boolean;
  meta: AnalyzeMeta | null;
  globalError: { code: string; message: string; detail?: string } | null;
  showFurigana: boolean;
  showRomaji: boolean;
  onToggleFurigana: () => void;
  onToggleRomaji: () => void;
  onAnalyzeAll: () => void;
  onAnalyzeOne: (index: number) => void;
  onOpenSettings: () => void;
  songTitle: string;
  songArtist: string;
}

function Toggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
        pressed
          ? "bg-accent-soft text-accent ring-1 ring-accent/30"
          : "bg-surface-2 text-muted hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}

function PendingCard({
  entry,
  dict,
  language,
  onAnalyze,
}: {
  entry: AnalysisEntry;
  dict: Dict;
  language: Language;
  onAnalyze: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface/60 p-4">
      <span className="font-mono text-xs text-muted">#{entry.index + 1}</span>
      <p className="mt-1 font-jp text-xl leading-relaxed">{entry.text}</p>

      {entry.loading ? (
        <div className="mt-3">
          <div className="flex items-center gap-2 text-sm text-muted">
            <Spinner />
            <span>{dict.analysis.analyzing}</span>
          </div>
          <p className="mt-1 text-xs text-muted">{dict.analysis.wait}</p>
          <div className="mt-3 space-y-2">
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
      ) : entry.errorCode ? (
        <div className="mt-3">
          <ErrorNotice
            message={translateError(language, entry.errorCode)}
            action={
              <button
                type="button"
                onClick={onAnalyze}
                className="rounded-lg bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:bg-line"
              >
                {dict.analysis.retry}
              </button>
            }
          />
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAnalyze}
            className="inline-flex items-center gap-1.5 rounded-lg btn-primary px-3 py-1.5 text-xs font-semibold"
          >
            <Sparkles className="size-3.5" aria-hidden />
            {dict.analysis.analyzeOne}
          </button>
          <span className="text-xs text-muted">{dict.analysis.pending}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Thẻ phân tích đang thu gọn: chỉ còn số thứ tự, câu tiếng Nhật và nghĩa tự nhiên.
 * Bấm vào để mở lại phân tích đầy đủ.
 */
function CollapsedCard({
  entry,
  analysis,
  dict,
  onExpand,
}: {
  entry: AnalysisEntry;
  analysis: LineAnalysis;
  dict: Dict;
  onExpand: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={onExpand}
      title={dict.analysis.expand}
      className="group flex w-full items-start gap-2.5 rounded-2xl border border-line bg-surface/60 px-3 py-2.5 text-left transition-colors hover:bg-surface-2 sm:px-4 sm:py-3"
    >
      <ChevronRight
        className="mt-1 size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
      <span className="mt-0.5 shrink-0 font-mono text-xs text-muted">#{entry.index + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-jp text-base text-fg" title={entry.text}>
          {entry.text}
        </span>
        <span className="mt-0.5 block truncate text-sm text-muted" title={analysis.natural}>
          {analysis.natural}
        </span>
      </span>
    </button>
  );
}

export function AnalysisPanel({
  dict,
  language,
  entries,
  collapsed,
  onToggleCollapse,
  pendingCount,
  anyLoading,
  meta,
  globalError,
  showFurigana,
  showRomaji,
  onToggleFurigana,
  onToggleRomaji,
  onAnalyzeAll,
  onAnalyzeOne,
  onOpenSettings,
  songTitle,
  songArtist,
}: Props) {
  const [copiedAll, setCopiedAll] = useState(false);
  const analyzed = entries.filter((entry) => entry.analysis);

  const handleCopyAll = async () => {
    const header = [songTitle, songArtist].filter(Boolean).join(" — ");
    const body = analyzed.map((entry) => analysisToMarkdown(entry.analysis as LineAnalysis, dict)).join("\n\n---\n\n");
    const ok = await copyText(header ? `# ${header}\n\n${body}` : body);
    if (!ok) return;
    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 1600);
  };

  return (
    <section className="stage-panel flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Equalizer bars={4} className="h-3.5" />
          {dict.analysis.title}
        </h2>
        {meta ? (
          <span className="hidden text-xs text-muted xl:inline">
            {format(dict.analysis.meta, {
              model: meta.model,
              generated: meta.generated,
              cached: meta.cached,
            })}
          </span>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Toggle pressed={showFurigana} onClick={onToggleFurigana}>
            {dict.analysis.furigana}
          </Toggle>
          <Toggle pressed={showRomaji} onClick={onToggleRomaji}>
            {dict.analysis.romaji}
          </Toggle>
          {analyzed.length > 0 ? (
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1 text-xs font-medium text-muted transition-colors hover:text-fg"
            >
              {copiedAll ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
              <span className="hidden sm:inline">{copiedAll ? dict.analysis.copied : dict.analysis.copyAll}</span>
            </button>
          ) : null}
          {pendingCount > 0 ? (
            <button
              type="button"
              onClick={onAnalyzeAll}
              disabled={anyLoading}
              className="inline-flex items-center gap-1.5 rounded-lg btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {anyLoading ? <Spinner className="size-3.5" /> : <Sparkles className="size-3.5" aria-hidden />}
              {format(dict.analysis.analyze, { n: pendingCount })}
            </button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
        {globalError ? (
          <ErrorNotice
            message={translateError(language, globalError.code, globalError.message)}
            detail={globalError.detail}
            action={
              globalError.code === "AI_NOT_CONFIGURED" || globalError.code === "AI_AUTH" ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="rounded-lg bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:bg-line"
                >
                  {dict.ai.openSettings}
                </button>
              ) : null
            }
          />
        ) : null}

        {meta?.fallbackFrom ? (
          <p className="rounded-xl border border-warn/35 bg-warn/10 px-3 py-2 text-xs leading-relaxed text-fg">
            {format(dict.analysis.fallbackNotice, { from: meta.fallbackFrom, to: meta.model })}
          </p>
        ) : null}

        {entries.length === 0 ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-4 py-10 text-center">
            <div className="grid size-28 place-items-center rounded-full border border-line bg-accent-soft shadow-[0_0_50px_-10px_var(--teal)] ring-8 ring-accent/10">
              <Equalizer bars={11} className="h-11" />
            </div>
            <h3 className="text-stage mt-6 text-xl font-extrabold">{dict.analysis.emptyTitle}</h3>
            <p className="mt-1.5 max-w-sm text-sm text-muted">{dict.analysis.emptyDesc}</p>
            <ol className="mt-6 grid w-full max-w-2xl gap-2.5 text-left text-sm text-fg-soft sm:grid-cols-3">
              {dict.analysis.steps.map((step, i) => (
                <li key={i} className="rounded-xl border border-line bg-surface p-3">
                  <span className="mb-2 grid size-7 place-items-center rounded-full bg-accent text-xs font-bold text-accent-fg">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          entries.map((entry) => {
            const key = `${language}:${entry.index}`;
            if (!entry.analysis) {
              return (
                <PendingCard
                  key={key}
                  entry={entry}
                  dict={dict}
                  language={language}
                  onAnalyze={() => onAnalyzeOne(entry.index)}
                />
              );
            }
            return collapsed.has(entry.index) ? (
              <CollapsedCard
                key={key}
                entry={entry}
                analysis={entry.analysis}
                dict={dict}
                onExpand={() => onToggleCollapse(entry.index)}
              />
            ) : (
              <AnalysisCard
                key={key}
                index={entry.index}
                analysis={entry.analysis}
                dict={dict}
                showFurigana={showFurigana}
                showRomaji={showRomaji}
                onCollapse={() => onToggleCollapse(entry.index)}
              />
            );
          })
        )}
      </div>
    </section>
  );
}
