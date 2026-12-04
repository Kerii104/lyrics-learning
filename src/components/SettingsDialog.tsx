"use client";

import { CheckCircle2, Eye, EyeOff, ExternalLink, KeyRound, Server, X } from "lucide-react";
import { useEffect, useState } from "react";

import { ErrorNotice, Spinner } from "@/components/ui";
import { ApiError, testAiConnection } from "@/lib/client/api";
import type { AiSettings } from "@/lib/client/settings";
import { format, translateError, type Dict } from "@/lib/i18n";
import type { AiStatus, Language, ProviderId } from "@/lib/types";

const KEY_LINKS: Partial<Record<ProviderId, string>> = {
  gemini: "https://aistudio.google.com/apikey",
  openai: "https://platform.openai.com/api-keys",
  anthropic: "https://console.anthropic.com/settings/keys",
};

const FALLBACK_PROVIDERS: AiStatus["defaults"] = [
  { id: "gemini", label: "Google Gemini", defaultModel: "gemini-4-hydrogen", byok: true },
  { id: "openai", label: "OpenAI", defaultModel: "gpt-6.2-sol", byok: true },
  { id: "anthropic", label: "Anthropic Claude", defaultModel: "claude-sonnet-5-5", byok: true },
];

interface Props {
  open: boolean;
  dict: Dict;
  language: Language;
  status: AiStatus | null;
  settings: AiSettings;
  onSave: (settings: AiSettings) => void;
  onClose: () => void;
}

export function SettingsDialog(props: Props) {
  // Chỉ mount form khi mở: mỗi lần mở là một phiên mới, không cần effect để đặt lại state.
  if (!props.open) return null;
  return <SettingsForm {...props} />;
}

function SettingsForm({ dict, language, status, settings, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testOk, setTestOk] = useState<string | null>(null);
  const [testError, setTestError] = useState<{ code: string; detail?: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const providers = (status?.defaults ?? FALLBACK_PROVIDERS).filter((p) => p.byok);
  const selected = providers.find((p) => p.id === draft.provider) ?? providers[0];
  const modelOptions = dict.settings.modelOptions[draft.provider];
  const serverProvider = status?.defaults.find((p) => p.id === status.provider);

  const handleTest = async () => {
    setTesting(true);
    setTestOk(null);
    setTestError(null);
    try {
      const result = await testAiConnection(draft);
      setTestOk(format(dict.settings.testOk, { ms: result.latencyMs }));
    } catch (err) {
      setTestError({
        code: err instanceof ApiError ? err.code : "UNKNOWN",
        detail: err instanceof ApiError ? err.detail : undefined,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    onSave({
      provider: draft.provider,
      apiKey: draft.apiKey.trim(),
      model: draft.model.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-panel p-4 shadow-2xl sm:p-5"
      >
        <header className="flex items-center gap-2">
          <KeyRound className="size-4 text-accent" aria-hidden />
          <h2 id="settings-title" className="text-base font-semibold">
            {dict.settings.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
            aria-label={dict.settings.close}
          >
            <X className="size-4" />
          </button>
        </header>

        {/* Trạng thái máy chủ */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
          <Server className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted">{dict.settings.serverStatus}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm">
              <span
                className={`size-1.5 shrink-0 rounded-full ${status?.configured ? "bg-ok" : "bg-warn"}`}
                aria-hidden
              />
              <span className="min-w-0 break-words">
                {status?.configured
                  ? format(dict.settings.serverConfigured, {
                      provider: serverProvider?.label ?? status.provider ?? "",
                      model: status.model ?? "",
                    })
                  : dict.settings.serverNotConfigured}
              </span>
            </p>
          </div>
        </div>

        {/* Key của người dùng */}
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium">{dict.settings.useOwnKey}</p>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">{dict.settings.provider}</span>
            <select
              value={draft.provider}
              onChange={(event) => {
                setDraft({ ...draft, provider: event.target.value as ProviderId });
                setTestOk(null);
                setTestError(null);
              }}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
            >
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 flex items-center gap-2 text-xs font-medium text-muted">
              {dict.settings.apiKey}
              {KEY_LINKS[draft.provider] ? (
                <a
                  href={KEY_LINKS[draft.provider]}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-accent hover:underline"
                >
                  {dict.settings.getKey}
                  <ExternalLink className="size-3" aria-hidden />
                </a>
              ) : null}
            </span>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={draft.apiKey}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setDraft({ ...draft, apiKey: event.target.value });
                  setTestOk(null);
                  setTestError(null);
                }}
                placeholder={dict.settings.apiKeyPlaceholder}
                className="w-full rounded-xl border border-line bg-surface py-2 pr-9 pl-3 font-mono text-sm outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={() => setShowKey((value) => !value)}
                className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-fg"
                aria-label={showKey ? "Hide" : "Show"}
              >
                {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">{dict.settings.model}</span>
            <input
              value={draft.model}
              list="model-options"
              onChange={(event) => setDraft({ ...draft, model: event.target.value })}
              placeholder={format(dict.settings.modelPlaceholder, { model: selected?.defaultModel ?? "" })}
              spellCheck={false}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-accent"
            />
            <datalist id="model-options">
              {modelOptions.map((option) => (
                <option key={option.value} value={option.value} label={option.label} />
              ))}
            </datalist>
            <span className="mt-1 block text-xs leading-relaxed text-muted">{dict.settings.modelHint}</span>
          </label>

          <p className="text-xs leading-relaxed text-muted">{dict.settings.storageNote}</p>

          {testOk ? (
            <p className="flex items-center gap-2 rounded-xl border border-ok/35 bg-ok/10 px-3 py-2 text-sm text-fg">
              <CheckCircle2 className="size-4 shrink-0 text-ok" aria-hidden />
              {testOk}
            </p>
          ) : null}
          {testError ? (
            <ErrorNotice message={translateError(language, testError.code)} detail={testError.detail} />
          ) : null}
        </div>

        <footer className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || !draft.apiKey.trim()}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-2 disabled:opacity-50"
          >
            {testing ? <Spinner /> : null}
            {testing ? dict.settings.testing : dict.settings.test}
          </button>

          {draft.apiKey ? (
            <button
              type="button"
              onClick={() => {
                const cleared = { ...draft, apiKey: "", model: "" };
                setDraft(cleared);
                onSave(cleared);
              }}
              className="rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:text-danger"
            >
              {dict.settings.clearKey}
            </button>
          ) : null}

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:text-fg"
            >
              {dict.settings.cancel}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
            >
              {dict.settings.save}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
