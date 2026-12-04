"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AnalysisPanel, type AnalysisEntry } from "@/components/AnalysisPanel";
import { AiBanner, Header } from "@/components/Header";
import { LyricsPanel } from "@/components/LyricsPanel";
import { SearchPanel } from "@/components/SearchPanel";
import { SettingsDialog } from "@/components/SettingsDialog";
import { analyzeLyrics, ApiError, fetchAiStatus, fetchSong } from "@/lib/client/api";
import {
  parseAiSettings,
  serializeAiSettings,
  SETTINGS_KEY,
  type AiSettings,
} from "@/lib/client/settings";
import { toggleSelection } from "@/lib/client/selection";
import { useLocalStorage } from "@/lib/client/use-local-storage";
import { format, getDictionary } from "@/lib/i18n";
import { getLyricLines } from "@/lib/lyrics/parse";
import type { AiStatus, AnalyzeMeta, Language, LineAnalysis, ProviderId, Song } from "@/lib/types";

/** Số câu mỗi lần gọi AI và số yêu cầu chạy song song. */
const BATCH_SIZE = 4;
const CONCURRENCY = 2;

const LANG_KEY = "uk-lang";
const THEME_KEY = "uk-theme";

const resultKey = (language: Language, index: number) => `${language}:${index}`;

const PROVIDER_LABELS: Record<ProviderId, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  "openai-compatible": "OpenAI-compatible",
};

export function App() {
  const [langRaw, setLangRaw] = useLocalStorage(LANG_KEY, "vi");
  const [themeRaw, setThemeRaw] = useLocalStorage(THEME_KEY, "dark");
  const [settingsRaw, setSettingsRaw] = useLocalStorage(SETTINGS_KEY, "");

  const language: Language = langRaw === "en" ? "en" : "vi";
  const theme: "light" | "dark" = themeRaw === "light" ? "light" : "dark";
  const settings = useMemo(() => parseAiSettings(settingsRaw), [settingsRaw]);

  const [status, setStatus] = useState<AiStatus | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [song, setSong] = useState<Song | null>(null);
  const [loadingSong, setLoadingSong] = useState(false);
  const [songError, setSongError] = useState<{ code: string; message: string } | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [results, setResults] = useState<Record<string, LineAnalysis>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<AnalyzeMeta | null>(null);
  const [globalError, setGlobalError] = useState<{ code: string; message: string; detail?: string } | null>(null);

  const [showFurigana, setShowFurigana] = useState(true);
  const [showRomaji, setShowRomaji] = useState(false);
  const [mobileTab, setMobileTab] = useState<"lyrics" | "analysis">("lyrics");

  const runId = useRef(0);
  const lastClicked = useRef<number | null>(null);
  const songController = useRef<AbortController | null>(null);

  const dict = getDictionary(language);
  const lines = useMemo(() => (song ? getLyricLines(song.items) : []), [song]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    let active = true;
    fetchAiStatus()
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch(() => {
        if (active) setStatus(null);
      });
    return () => {
      active = false;
      songController.current?.abort();
    };
  }, []);

  const applySong = useCallback((next: Song) => {
    runId.current += 1;
    lastClicked.current = null;
    setSong(next);
    setSelected([]);
    setResults({});
    setLoading({});
    setErrors({});
    setMeta(null);
    setGlobalError(null);
    setMobileTab("lyrics");
  }, []);

  const loadSong = useCallback(
    async (id: string, title?: string) => {
      songController.current?.abort();
      const controller = new AbortController();
      songController.current = controller;
      setLoadingSong(true);
      setSongError(null);
      try {
        const loaded = await fetchSong(id, controller.signal, title);
        if (controller.signal.aborted) return;
        applySong(loaded);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setSongError({
          code: err instanceof ApiError ? err.code : "UNKNOWN",
          message: err instanceof Error ? err.message : "",
        });
      } finally {
        if (!controller.signal.aborted) setLoadingSong(false);
      }
    },
    [applySong],
  );

  /** Phân tích các dòng `indices` bằng ngôn ngữ `lang` (chia lô, chạy song song có giới hạn). */
  const runAnalysis = useCallback(
    async (indices: number[], lang: Language) => {
      if (!song || indices.length === 0) return;
      const currentSong = song;
      const allLines = getLyricLines(currentSong.items);
      const id = runId.current;

      setLoading((prev) => {
        const next = { ...prev };
        for (const index of indices) next[resultKey(lang, index)] = true;
        return next;
      });
      setErrors((prev) => {
        const next = { ...prev };
        for (const index of indices) delete next[resultKey(lang, index)];
        return next;
      });
      setGlobalError(null);

      const batches: number[][] = [];
      for (let i = 0; i < indices.length; i += BATCH_SIZE) {
        batches.push(indices.slice(i, i + BATCH_SIZE));
      }

      let cursor = 0;
      const worker = async () => {
        while (cursor < batches.length) {
          const batch = batches[cursor++];
          try {
            const response = await analyzeLyrics(
              {
                song: { title: currentSong.title, artist: currentSong.artist },
                lines: allLines,
                targets: batch,
                language: lang,
              },
              settings,
            );
            if (runId.current !== id) return;
            setResults((prev) => {
              const next = { ...prev };
              for (const [key, value] of Object.entries(response.results)) {
                next[resultKey(lang, Number(key))] = value;
              }
              return next;
            });
            setMeta(response.meta);
            if (response.error) {
              const code = response.error.code;
              setErrors((prev) => {
                const next = { ...prev };
                for (const index of batch) {
                  if (!response.results[String(index)]) next[resultKey(lang, index)] = code;
                }
                return next;
              });
            }
          } catch (err) {
            if (runId.current !== id) return;
            const code = err instanceof ApiError ? err.code : "UNKNOWN";
            const detail = err instanceof ApiError ? err.detail : undefined;
            const message = err instanceof Error ? err.message : "";
            // Lỗi cấu hình hiển thị một lần ở đầu bảng, không lặp lại trên từng câu.
            if (code === "AI_NOT_CONFIGURED" || code === "AI_AUTH") {
              setGlobalError({ code, message, detail });
            }
            setErrors((prev) => {
              const next = { ...prev };
              for (const index of batch) next[resultKey(lang, index)] = code;
              return next;
            });
          } finally {
            if (runId.current === id) {
              setLoading((prev) => {
                const next = { ...prev };
                for (const index of batch) delete next[resultKey(lang, index)];
                return next;
              });
            }
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, () => worker()));
    },
    [song, settings],
  );

  const toggleLine = (index: number, shiftKey: boolean) => {
    // Phải đọc "điểm neo" trước khi gọi setState: hàm cập nhật chạy ở lần render sau,
    // lúc đó lastClicked.current đã bị ghi đè thành `index` và khoảng chọn sẽ bị thu về 1 dòng.
    const anchor = lastClicked.current;
    setSelected((prev) => toggleSelection(prev, index, anchor, shiftKey));
    lastClicked.current = index;
  };

  const analyzed = useMemo(
    () => new Set(selected.filter((index) => results[resultKey(language, index)])),
    [selected, results, language],
  );
  const pending = selected.filter(
    (index) => !results[resultKey(language, index)] && !loading[resultKey(language, index)],
  );
  const anyLoading = selected.some((index) => loading[resultKey(language, index)]);

  const analyzeSelected = () => {
    if (pending.length > 0) {
      setMobileTab("analysis");
      void runAnalysis(pending, language);
    }
  };

  const analyzeOne = (index: number) => {
    setSelected((prev) => (prev.includes(index) ? prev : [...prev, index].sort((a, b) => a - b)));
    setMobileTab("analysis");
    if (!results[resultKey(language, index)] && !loading[resultKey(language, index)]) {
      void runAnalysis([index], language);
    }
  };

  const handleLanguage = (next: Language) => {
    if (next === language) return;
    setLangRaw(next);
    // Chuyển nhanh: nếu đang xem phân tích, tải bản giải thích ở ngôn ngữ mới
    // cho những câu chưa có kết quả ở ngôn ngữ đó (câu đã có sẽ hiện ra ngay, không gọi lại AI).
    const viewed = selected.filter((index) => results[resultKey(language, index)]);
    const missing = viewed.filter((index) => !results[resultKey(next, index)]);
    if (missing.length > 0) void runAnalysis(missing, next);
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setThemeRaw(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
  };

  const handleSaveSettings = (next: AiSettings) => {
    setSettingsRaw(serializeAiSettings(next));
    setGlobalError(null);
  };

  const ownKey = Boolean(settings.apiKey);
  const aiReady = ownKey || Boolean(status?.configured);
  const aiLabel = ownKey
    ? format(dict.ai.serverReady, {
        provider: PROVIDER_LABELS[settings.provider],
        model:
          settings.model || status?.defaults.find((p) => p.id === settings.provider)?.defaultModel || "",
      })
    : status?.configured
      ? format(dict.ai.serverReady, {
          provider: status.provider ? PROVIDER_LABELS[status.provider] : "",
          model: status.model ?? "",
        })
      : dict.ai.serverMissing;

  const showBanner = status !== null && !status.configured && !ownKey && !bannerDismissed;

  const entries: AnalysisEntry[] = selected.map((index) => ({
    index,
    text: lines[index] ?? "",
    analysis: results[resultKey(language, index)],
    loading: Boolean(loading[resultKey(language, index)]),
    errorCode: errors[resultKey(language, index)],
  }));

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <Header
        dict={dict}
        language={language}
        onLanguage={handleLanguage}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setSettingsOpen(true)}
        aiLabel={aiLabel}
        aiReady={aiReady}
        usingOwnKey={ownKey}
      />

      {showBanner ? (
        <AiBanner
          dict={dict}
          onOpenSettings={() => setSettingsOpen(true)}
          onDismiss={() => setBannerDismissed(true)}
        />
      ) : null}

      <main className="mx-auto flex w-full max-w-[1480px] min-h-0 flex-1 flex-col px-3 py-3 sm:px-5 sm:py-4">
        {/* Trên màn hình nhỏ: chuyển qua lại giữa lời bài hát và phân tích */}
        <div className="mb-3 grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-line bg-panel p-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab("lyrics")}
            aria-pressed={mobileTab === "lyrics"}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              mobileTab === "lyrics" ? "bg-accent-soft text-accent" : "text-muted hover:text-fg"
            }`}
          >
            {dict.lyrics.tab}
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("analysis")}
            aria-pressed={mobileTab === "analysis"}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              mobileTab === "analysis" ? "bg-accent-soft text-accent" : "text-muted hover:text-fg"
            }`}
          >
            {dict.analysis.title}
            {selected.length > 0 ? ` (${selected.length})` : ""}
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className={`min-h-0 min-w-0 lg:block lg:h-full ${mobileTab === "lyrics" ? "block" : "hidden"}`}>
            {/* Giữ SearchPanel luôn được mount để không mất kết quả tìm kiếm khi quay lại. */}
            <div className={song ? "hidden" : "h-full"}>
              <SearchPanel
                dict={dict}
                language={language}
                loadingSong={loadingSong}
                songError={songError}
                onPickSong={(id, title) => void loadSong(id, title)}
                onUseManual={applySong}
              />
            </div>
            {song ? (
              <LyricsPanel
                dict={dict}
                song={song}
                lines={lines}
                selected={selected}
                analyzed={analyzed}
                pendingCount={pending.length}
                anyLoading={anyLoading}
                onToggle={toggleLine}
                onSelectAll={() => setSelected(lines.map((_, index) => index))}
                onClear={() => setSelected([])}
                onAnalyzeOne={analyzeOne}
                onAnalyzeSelected={analyzeSelected}
                onBack={() => setSong(null)}
              />
            ) : null}
          </div>

          <div className={`min-h-0 min-w-0 lg:block lg:h-full ${mobileTab === "analysis" ? "block" : "hidden"}`}>
            <AnalysisPanel
              dict={dict}
              language={language}
              entries={entries}
              pendingCount={pending.length}
              anyLoading={anyLoading}
              meta={meta}
              globalError={globalError}
              showFurigana={showFurigana}
              showRomaji={showRomaji}
              onToggleFurigana={() => setShowFurigana((value) => !value)}
              onToggleRomaji={() => setShowRomaji((value) => !value)}
              onAnalyzeAll={analyzeSelected}
              onAnalyzeOne={analyzeOne}
              onOpenSettings={() => setSettingsOpen(true)}
              songTitle={song?.title ?? ""}
              songArtist={song?.artist ?? ""}
            />
          </div>
        </div>
      </main>

      <SettingsDialog
        open={settingsOpen}
        dict={dict}
        language={language}
        status={status}
        settings={settings}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
