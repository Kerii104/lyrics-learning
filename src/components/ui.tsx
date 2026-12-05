"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

import type { Dict } from "@/lib/i18n";
import type { JlptLevel, NoteType, PartOfSpeech } from "@/lib/types";

const LEVEL_VAR: Record<JlptLevel, string> = {
  N5: "var(--lvl-n5)",
  N4: "var(--lvl-n4)",
  N3: "var(--lvl-n3)",
  N2: "var(--lvl-n2)",
  N1: "var(--lvl-n1)",
  OUT: "var(--lvl-out)",
};

/** Nhãn cấp độ JLPT (N5 → N1, hoặc "Ngoài JLPT"). */
export function LevelBadge({ level, dict, title }: { level: JlptLevel; dict: Dict; title?: string }) {
  const color = LEVEL_VAR[level];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap"
      style={{
        color,
        backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 40%, transparent)`,
      }}
      title={title}
    >
      {dict.levels[level]}
    </span>
  );
}

export function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}

export function PosBadge({ pos, dict }: { pos: PartOfSpeech; dict: Dict }) {
  return <Pill>{dict.pos[pos]}</Pill>;
}

const NOTE_TONE: Record<NoteType, "warn" | "purple" | "accent" | "muted"> = {
  contraction: "warn",
  inversion: "warn",
  omission: "warn",
  metaphor: "purple",
  wordplay: "purple",
  poetic: "accent",
  register: "accent",
  other: "muted",
};

const NOTE_COLOR = {
  warn: "var(--warn)",
  purple: "var(--lvl-out)",
  accent: "var(--accent)",
  muted: "var(--muted)",
} as const;

/** Nhãn loại hiện tượng lời nhạc (rút gọn, đảo ngữ, ẩn dụ…). */
export function NoteTypeBadge({ type, dict }: { type: NoteType; dict: Dict }) {
  const color = NOTE_COLOR[NOTE_TONE[type]];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap"
      style={{
        color,
        backgroundColor: `color-mix(in oklab, ${color} 13%, transparent)`,
      }}
    >
      {dict.noteTypes[type]}
    </span>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden />;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-surface-2 ${className}`} aria-hidden />;
}

export function ErrorNotice({
  message,
  detail,
  action,
}: {
  message: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-danger/35 bg-danger/10 px-3.5 py-3 text-sm text-fg"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="leading-relaxed">{message}</p>
        {detail ? <p className="mt-1 font-mono text-[11px] break-words text-muted">{detail}</p> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** Thanh sóng âm trang trí (không mang thông tin nên ẩn với trình đọc màn hình). */
export function Equalizer({ bars = 7, className = "h-4" }: { bars?: number; className?: string }) {
  return (
    <span className={`eq ${className}`} aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}
