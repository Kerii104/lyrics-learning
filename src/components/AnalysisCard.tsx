"use client";

import {
  BookOpen,
  Check,
  ChevronUp,
  Copy,
  ExternalLink,
  GraduationCap,
  MessageSquareQuote,
  Music,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { HighlightedLine } from "@/components/HighlightedLine";
import { Ruby } from "@/components/Ruby";
import { LevelBadge, NoteTypeBadge, Pill, PosBadge } from "@/components/ui";
import { analysisToMarkdown, copyText, jishoUrl } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import type { LineAnalysis } from "@/lib/types";

interface Props {
  /** Chỉ số dòng (0-based) để hiển thị. */
  index: number;
  analysis: LineAnalysis;
  dict: Dict;
  showFurigana: boolean;
  showRomaji: boolean;
  /** Khi có: hiện nút "Thu gọn" để thu thẻ này lại thành một dòng ngắn. */
  onCollapse?: () => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-x-2.5 sm:grid-cols-[6.5rem_1fr]">
      <dt className="pt-[0.15rem] text-xs text-muted">{label}</dt>
      <dd className="leading-relaxed text-fg-soft">{children}</dd>
    </div>
  );
}

/**
 * Câu ví dụ có dạng "日本語 (bản dịch)". Tách hai phần để bản dịch luôn dùng font giao diện
 * (đủ dấu tiếng Việt), không phụ thuộc vào font Nhật của máy người dùng.
 */
function ExampleText({ text }: { text: string }) {
  const at = text.indexOf(" (");
  if (at === -1 || !text.endsWith(")")) return <span className="font-jp">{text}</span>;
  return (
    <>
      <span className="font-jp">{text.slice(0, at)}</span>{" "}
      <span className="text-muted">({text.slice(at + 2, -1)})</span>
    </>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-bold tracking-wider text-accent uppercase">
      {icon}
      {children}
      <span className="h-px flex-1 bg-gradient-to-r from-line to-transparent" aria-hidden />
    </h4>
  );
}

export function AnalysisCard({ index, analysis, dict, showFurigana, showRomaji, onCollapse }: Props) {
  const [copied, setCopied] = useState(false);
  const a = analysis;

  const handleCopy = async () => {
    const ok = await copyText(analysisToMarkdown(a, dict));
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <article className="animate-card-in rounded-2xl border border-line border-l-4 border-l-teal bg-surface p-4 shadow-sm sm:p-5">
      <header className="flex items-center gap-2">
        <span className="font-mono text-xs text-muted">#{index + 1}</span>
        <LevelBadge level={a.level} dict={dict} title={dict.analysis.level} />
        <div className="ml-auto flex items-center gap-1">
          {onCollapse ? (
            <button
              type="button"
              onClick={onCollapse}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg"
              title={dict.analysis.collapse}
            >
              <ChevronUp className="size-3.5" aria-hidden />
              <span>{dict.analysis.collapse}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            title={dict.analysis.copy}
          >
            {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
            <span>{copied ? dict.analysis.copied : dict.analysis.copy}</span>
          </button>
        </div>
      </header>

      {/* Câu gốc + furigana */}
      <p className="mt-2 font-jp text-2xl leading-[2.2] tracking-wide sm:text-[26px]">
        <Ruby segments={a.furigana} show={showFurigana} />
      </p>
      {!showFurigana && a.kana ? (
        <p className="mt-0.5 font-jp text-sm leading-relaxed text-muted">{a.kana}</p>
      ) : null}
      {showRomaji && a.romaji ? (
        <p className="mt-0.5 text-sm leading-relaxed text-muted italic">{a.romaji}</p>
      ) : null}

      {/* Bản dịch */}
      <dl className="mt-4 grid gap-2 rounded-xl border border-accent/20 bg-accent-soft/60 p-3 text-sm">
        <div className="grid grid-cols-[5.5rem_1fr] gap-x-2.5 sm:grid-cols-[6.5rem_1fr]">
          <dt className="pt-[0.1rem] text-xs font-semibold text-muted">{dict.analysis.literal}</dt>
          <dd className="leading-relaxed text-fg-soft">{a.literal}</dd>
        </div>
        <div className="grid grid-cols-[5.5rem_1fr] gap-x-2.5 sm:grid-cols-[6.5rem_1fr]">
          <dt className="pt-[0.1rem] text-xs font-semibold text-muted">{dict.analysis.natural}</dt>
          <dd className="leading-relaxed font-medium text-fg">{a.natural}</dd>
        </div>
      </dl>

      {a.contextNote ? (
        <p className="mt-2.5 flex items-start gap-2 text-xs leading-relaxed text-muted">
          <MessageSquareQuote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">{dict.analysis.context}: </span>
            {a.contextNote}
          </span>
        </p>
      ) : null}

      {/* Ngữ pháp */}
      <section className="mt-5">
        <SectionTitle icon={<GraduationCap className="size-3.5" aria-hidden />}>
          {dict.analysis.grammar}
        </SectionTitle>
        {a.grammar.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{dict.analysis.grammarEmpty}</p>
        ) : (
          <>
            <div className="mt-2.5">
              <HighlightedLine text={a.original} surfaces={a.grammar.map((g) => g.surface)} />
            </div>
            <ol className="mt-3 space-y-2.5">
              {a.grammar.map((g, i) => (
                <li key={i} className="rounded-xl border border-line/70 bg-panel p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent">
                      {i + 1}
                    </span>
                    <span className="font-jp text-base font-semibold">{g.pattern}</span>
                    <LevelBadge level={g.level} dict={dict} />
                    {g.tags.map((tag) => (
                      <Pill key={tag}>{dict.tags[tag]}</Pill>
                    ))}
                  </div>
                  <dl className="mt-2 space-y-1.5 text-sm">
                    <Row label={dict.analysis.inSentence}>
                      <span className="font-jp">{g.surface}</span>
                    </Row>
                    <Row label={dict.analysis.function}>{g.meaning}</Row>
                    {g.nuance ? <Row label={dict.analysis.nuance}>{g.nuance}</Row> : null}
                    {g.example ? (
                      <Row label={dict.analysis.example}>
                        <ExampleText text={g.example} />
                      </Row>
                    ) : null}
                    {g.levelNote ? <Row label={dict.analysis.level}>{g.levelNote}</Row> : null}
                  </dl>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      {/* Từ vựng */}
      <section className="mt-5">
        <SectionTitle icon={<BookOpen className="size-3.5" aria-hidden />}>
          {dict.analysis.vocab}
        </SectionTitle>
        {a.vocab.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{dict.analysis.vocabEmpty}</p>
        ) : (
          <ul className="mt-2.5 space-y-2.5">
            {a.vocab.map((v, i) => (
              <li key={i} className="rounded-xl border border-line/70 bg-panel p-3">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-jp text-lg font-semibold">{v.surface}</span>
                  {v.dictionaryForm !== v.surface ? (
                    <span className="font-jp text-sm text-muted">→ {v.dictionaryForm}</span>
                  ) : null}
                  {v.reading ? <span className="font-jp text-sm text-muted">({v.reading})</span> : null}
                  <PosBadge pos={v.pos} dict={dict} />
                  <LevelBadge level={v.level} dict={dict} />
                  <a
                    href={jishoUrl(v.dictionaryForm)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 self-center rounded-md px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:bg-surface-2 hover:text-accent"
                    title={dict.analysis.openJisho}
                  >
                    <span>Jisho</span>
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                </div>
                <dl className="mt-1.5 space-y-1 text-sm">
                  <Row label={dict.analysis.meaning}>{v.meaning}</Row>
                  {v.note ? <Row label={dict.analysis.note}>{v.note}</Row> : null}
                  {v.levelNote ? <Row label={dict.analysis.level}>{v.levelNote}</Row> : null}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Ghi chú lời nhạc */}
      {a.notes.length > 0 ? (
        <section className="mt-5">
          <SectionTitle icon={<Music className="size-3.5" aria-hidden />}>
            {dict.analysis.notes}
          </SectionTitle>
          <ul className="mt-2.5 space-y-2">
            {a.notes.map((note, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-fg-soft">
                <NoteTypeBadge type={note.type} dict={dict} />
                <span className="min-w-0 flex-1">{note.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
