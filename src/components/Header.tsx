"use client";

import { Moon, Settings, Sun } from "lucide-react";

import { Equalizer } from "@/components/ui";
import type { Dict } from "@/lib/i18n";
import type { Language } from "@/lib/types";

interface Props {
  dict: Dict;
  language: Language;
  onLanguage: (language: Language) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  /** Nhãn trạng thái AI (ví dụ "Google Gemini · gemini-4-hydrogen"). */
  aiLabel: string;
  aiReady: boolean;
  usingOwnKey: boolean;
}

export function Header({
  dict,
  language,
  onLanguage,
  theme,
  onToggleTheme,
  onOpenSettings,
  aiLabel,
  aiReady,
  usingOwnKey,
}: Props) {
  return (
    <header className="sticky top-0 z-30 h-16 shrink-0 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-full max-w-[1480px] items-center gap-3 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mark.svg" alt="" width={36} height={36} className="size-9 shrink-0 drop-shadow-md" />
          <div className="min-w-0 leading-tight">
            <div className="truncate font-bold tracking-tight">
              <span className="text-accent">Uta</span>Kaisetsu <span className="font-jp font-normal text-muted">歌解説</span>
            </div>
            <div className="hidden truncate text-[11px] text-muted sm:block">{dict.header.tagline}</div>
          </div>
        </div>

        <Equalizer bars={12} className="ml-3 hidden h-5 opacity-80 xl:inline-flex" />

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden items-center gap-2 rounded-full border border-line bg-panel px-2.5 py-1 text-xs text-muted transition-colors hover:text-fg md:inline-flex"
            title={dict.header.settings}
          >
            <span className={`size-1.5 rounded-full ${aiReady ? "bg-ok" : "bg-warn"}`} aria-hidden />
            <span className="max-w-[240px] truncate">
              {usingOwnKey ? `${dict.ai.ownKey} · ${aiLabel}` : aiLabel}
            </span>
          </button>

          <div
            role="group"
            aria-label={dict.header.langLabel}
            className="inline-flex rounded-full border border-line bg-panel p-0.5"
          >
            <button
              type="button"
              onClick={() => onLanguage("vi")}
              aria-pressed={language === "vi"}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                language === "vi" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
              }`}
            >
              VI
            </button>
            <button
              type="button"
              onClick={() => onLanguage("en")}
              aria-pressed={language === "en"}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                language === "en" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="grid size-8 place-items-center rounded-full border border-line bg-panel text-muted transition-colors hover:text-fg"
            title={theme === "dark" ? dict.header.themeToLight : dict.header.themeToDark}
            aria-label={theme === "dark" ? dict.header.themeToLight : dict.header.themeToDark}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="grid size-8 place-items-center rounded-full border border-line bg-panel text-muted transition-colors hover:text-fg"
            title={dict.header.settings}
            aria-label={dict.header.settings}
          >
            <Settings className="size-4" />
          </button>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-teal via-line to-pink" aria-hidden />
    </header>
  );
}

export function AiBanner({
  dict,
  onOpenSettings,
  onDismiss,
}: {
  dict: Dict;
  onOpenSettings: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="shrink-0 border-b border-warn/30 bg-warn/10 px-3 py-2 sm:px-5">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="min-w-0 flex-1 leading-relaxed text-fg-soft">{dict.ai.notReadyHint}</span>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg bg-warn px-2.5 py-1 font-semibold text-bg transition-opacity hover:opacity-90"
          >
            {dict.ai.openSettings}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg px-2 py-1 text-muted hover:text-fg"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
