"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { AnalysisPanel } from "@/components/AnalysisPanel";
import { AiBanner, Header } from "@/components/Header";
import { LyricsPanel } from "@/components/LyricsPanel";
import { SearchPanel } from "@/components/SearchPanel";
import { SettingsDialog } from "@/components/SettingsDialog";
import { fetchAiStatus } from "@/lib/client/api";
import {
  parseAiSettings,
  serializeAiSettings,
  SETTINGS_KEY,
  type AiSettings,
} from "@/lib/client/settings";
import { useLocalStorage } from "@/lib/client/use-local-storage";
import { useLyricsSession } from "@/lib/client/use-lyrics-session";
import { format, getDictionary } from "@/lib/i18n";
import type { AiStatus, Language, ProviderId, Song } from "@/lib/types";

const LANG_KEY = "uk-lang";
const THEME_KEY = "uk-theme";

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
  const [showFurigana, setShowFurigana] = useState(true);
  const [showRomaji, setShowRomaji] = useState(false);
  const [mobileTab, setMobileTab] = useState<"lyrics" | "analysis">("lyrics");

  const switchToAnalysis = useCallback(() => setMobileTab("analysis"), []);
  const session = useLyricsSession(language, settings, switchToAnalysis);

  const dict = getDictionary(language);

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
    };
  }, []);

  const handleApplySong = useCallback(
    (next: Song) => {
      session.applySong(next);
      setMobileTab("lyrics");
    },
    [session],
  );

  const handleLoadSong = useCallback(
    async (id: string, title?: string) => {
      await session.loadSong(id, title);
      setMobileTab("lyrics");
    },
    [session],
  );

  const handleLanguage = (next: Language) => {
    if (next === language) return;
    setLangRaw(next);
    // Chuyển nhanh: nếu đang xem phân tích, tải bản giải thích ở ngôn ngữ mới
    // cho những câu chưa có kết quả ở ngôn ngữ đó (câu đã có sẽ hiện ra ngay, không gọi lại AI).
    session.prefetchLanguage(next);
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setThemeRaw(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
  };

  const handleSaveSettings = (next: AiSettings) => {
    setSettingsRaw(serializeAiSettings(next));
    session.setGlobalError(null);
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
            {session.selected.length > 0 ? ` (${session.selected.length})` : ""}
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className={`min-h-0 min-w-0 lg:block lg:h-full ${mobileTab === "lyrics" ? "block" : "hidden"}`}>
            {/* Giữ SearchPanel luôn được mount để không mất kết quả tìm kiếm khi quay lại. */}
            <div className={session.song ? "hidden" : "h-full"}>
              <SearchPanel
                dict={dict}
                language={language}
                loadingSong={session.loadingSong}
                songError={session.songError}
                onPickSong={(id, title) => void handleLoadSong(id, title)}
                onUseManual={handleApplySong}
              />
            </div>
            {session.song ? (
              <LyricsPanel
                dict={dict}
                song={session.song}
                lines={session.lines}
                selected={session.selected}
                analyzed={session.analyzed}
                pendingCount={session.pendingCount}
                anyLoading={session.anyLoading}
                onToggle={session.toggleLine}
                onSelectAll={() => session.setSelected(session.lines.map((_, index) => index))}
                onClear={() => session.setSelected([])}
                onAnalyzeOne={session.analyzeOne}
                onAnalyzeSelected={session.analyzeSelected}
                onBack={() => session.setSong(null)}
              />
            ) : null}
          </div>

          <div className={`min-h-0 min-w-0 lg:block lg:h-full ${mobileTab === "analysis" ? "block" : "hidden"}`}>
            <AnalysisPanel
              dict={dict}
              language={language}
              entries={session.entries}
              pendingCount={session.pendingCount}
              anyLoading={session.anyLoading}
              meta={session.meta}
              globalError={session.globalError}
              showFurigana={showFurigana}
              showRomaji={showRomaji}
              onToggleFurigana={() => setShowFurigana((value) => !value)}
              onToggleRomaji={() => setShowRomaji((value) => !value)}
              onAnalyzeAll={session.analyzeSelected}
              onAnalyzeOne={session.analyzeOne}
              onOpenSettings={() => setSettingsOpen(true)}
              songTitle={session.song?.title ?? ""}
              songArtist={session.song?.artist ?? ""}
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
