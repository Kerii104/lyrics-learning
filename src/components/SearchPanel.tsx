"use client";

import { ChevronRight, ClipboardPaste, Globe, Music, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Equalizer, ErrorNotice, Pill, Skeleton, Spinner } from "@/components/ui";
import { ApiError, searchLyrics } from "@/lib/client/api";
import { formatDuration } from "@/lib/format";
import { format, sourceLabel, translateError, type Dict } from "@/lib/i18n";
import { parseLyrics } from "@/lib/lyrics/parse";
import type { Language, LyricsSearchResult, Song } from "@/lib/types";

const EXAMPLES = ["米津玄師 Lemon", "YOASOBI アイドル", "RADWIMPS 君の名は。", "Utada Hikaru First Love"];

interface Props {
  dict: Dict;
  language: Language;
  loadingSong: boolean;
  songError: { code: string; message: string } | null;
  onPickSong: (id: string, title: string) => void;
  onUseManual: (song: Song) => void;
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-accent-soft text-accent ring-1 ring-accent/40"
          : "text-muted hover:bg-surface-2 hover:text-fg"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

export function SearchPanel({ dict, language, loadingSong, songError, onPickSong, onUseManual }: Props) {
  const [tab, setTab] = useState<"web" | "manual">("web");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<LyricsSearchResult[]>([]);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [searched, setSearched] = useState(false);

  const [manualTitle, setManualTitle] = useState("");
  const [manualArtist, setManualArtist] = useState("");
  const [manualLyrics, setManualLyrics] = useState("");
  const [manualError, setManualError] = useState(false);

  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => controllerRef.current?.abort(), []);

  const runSearch = async (value: string) => {
    const q = value.trim();
    if (q.length < 2) return;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setLoading(true);
    setErrorCode(undefined);
    setSearched(true);
    try {
      const found = await searchLyrics(q, controller.signal);
      if (controller.signal.aborted) return;
      setResults(found);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setResults([]);
      setErrorCode(err instanceof ApiError ? err.code : "UNKNOWN");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const handleManualSubmit = () => {
    if (!manualLyrics.trim()) {
      setManualError(true);
      return;
    }
    setManualError(false);
    onUseManual({
      id: null,
      title: manualTitle.trim(),
      artist: manualArtist.trim(),
      source: "manual",
      items: parseLyrics(manualLyrics),
    });
  };

  return (
    <section className="stage-panel flex h-full min-h-0 flex-col">
      <div className="flex gap-1 border-b border-line p-2">
        <TabButton
          active={tab === "web"}
          onClick={() => setTab("web")}
          icon={<Globe className="size-4" aria-hidden />}
        >
          {dict.search.tabWeb}
        </TabButton>
        <TabButton
          active={tab === "manual"}
          onClick={() => setTab("manual")}
          icon={<ClipboardPaste className="size-4" aria-hidden />}
        >
          {dict.search.tabManual}
        </TabButton>
      </div>

      {tab === "web" ? (
        <>
          <form
            className="flex gap-2 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void runSearch(query);
            }}
          >
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={dict.search.placeholder}
                aria-label={dict.search.placeholder}
                className="w-full rounded-full border border-line bg-surface py-2.5 pr-8 pl-9 text-sm outline-none transition-colors focus:border-accent"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-fg"
                  aria-label="Clear"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            <button
              type="submit"
              disabled={loading || query.trim().length < 2}
              className="inline-flex shrink-0 items-center gap-2 rounded-full btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {loading ? <Spinner /> : null}
              {loading ? dict.search.searching : dict.search.button}
            </button>
          </form>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
            {songError ? <ErrorNotice message={translateError(language, songError.code, songError.message)} /> : null}

            {loading ? (
              <div className="space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-1.5 rounded-xl border border-line/60 p-3">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                ))}
              </div>
            ) : errorCode ? (
              <ErrorNotice message={translateError(language, errorCode)} />
            ) : results.length > 0 ? (
              <div>
                <p className="px-1 pb-1.5 text-xs text-muted">{format(dict.search.results, { n: results.length })}</p>
                <ul className="space-y-1">
                  {results.map((result) => (
                    <li key={result.id}>
                      <button
                        type="button"
                        disabled={loadingSong}
                        onClick={() => onPickSong(result.id, result.title)}
                        className="group flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors hover:border-line hover:bg-surface-2 disabled:opacity-60"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-jp text-[15px] font-medium">{result.title}</div>
                          <div className="truncate text-xs text-muted">
                            {result.artist || dict.search.unknownArtist}
                            {result.album ? ` · ${result.album}` : ""}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {result.synced ? <Pill>{dict.search.synced}</Pill> : null}
                          {result.duration ? (
                            <span className="font-mono text-[11px] text-muted">{formatDuration(result.duration)}</span>
                          ) : null}
                          <Pill>{sourceLabel(dict, result.source)}</Pill>
                          <ChevronRight
                            className="size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100"
                            aria-hidden
                          />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : searched ? (
              <div className="px-1 py-6 text-center">
                <p className="text-sm text-muted">{dict.search.noResults}</p>
                <p className="mt-2 text-xs leading-relaxed text-muted/80">{dict.search.noResultsHint}</p>
              </div>
            ) : (
              <div className="px-1 py-5">
                <div className="rounded-2xl border border-line bg-gradient-to-br from-accent-soft to-surface px-4 py-6 text-center">
                  <Equalizer bars={21} className="h-10" />
                  <h2 className="text-stage mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">{dict.search.heroTitle}</h2>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-fg-soft">{dict.search.idle}</p>
                </div>
                <div className="mt-5">
                  <p className="text-xs font-semibold text-muted">{dict.search.examples}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {EXAMPLES.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => {
                          setQuery(example);
                          void runSearch(example);
                        }}
                        className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-line bg-surface p-2 text-left font-jp text-sm text-fg-soft transition-colors hover:border-accent hover:text-accent"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent group-hover:text-pink">
                          <Music className="size-4" aria-hidden />
                        </span>
                        <span className="truncate">{example}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-5 text-xs leading-relaxed text-muted">{dict.search.sourceNote}</p>
              </div>
            )}

            {loadingSong ? (
              <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-muted">
                <Spinner />
                {dict.search.loadingLyrics}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <form
          className="flex min-h-0 flex-1 flex-col gap-3 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            handleManualSubmit();
          }}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">{dict.search.manualTitle}</span>
              <input
                value={manualTitle}
                onChange={(event) => setManualTitle(event.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">{dict.search.manualArtist}</span>
              <input
                value={manualArtist}
                onChange={(event) => setManualArtist(event.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </label>
          </div>

          <label className="flex min-h-[220px] flex-1 flex-col">
            <span className="mb-1 block text-xs font-medium text-muted">{dict.search.manualLyrics}</span>
            <textarea
              value={manualLyrics}
              onChange={(event) => {
                setManualLyrics(event.target.value);
                if (manualError) setManualError(false);
              }}
              placeholder={dict.search.manualPlaceholder}
              className="min-h-[200px] w-full flex-1 resize-none rounded-xl border border-line bg-surface p-3 font-jp text-base leading-relaxed outline-none focus:border-accent"
            />
          </label>

          {manualError ? <p className="text-xs text-danger">{dict.search.manualEmpty}</p> : null}

          <button
            type="submit"
            className="self-end rounded-xl btn-primary px-4 py-2 text-sm font-semibold"
          >
            {dict.search.manualUse}
          </button>
        </form>
      )}
    </section>
  );
}
