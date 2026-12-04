"use client";

import type { ReactNode } from "react";

export interface Span {
  start: number;
  end: number;
  index: number;
}

/**
 * Tìm vị trí các cụm `surfaces` trong `text` (không cho phép chồng lấn) để tô sáng
 * mẫu ngữ pháp ngay trên câu gốc. Mỗi cụm được đánh số ứng với danh sách giải thích.
 */
export function findSpans(text: string, surfaces: string[]): Span[] {
  const used = new Array<boolean>(text.length).fill(false);
  const spans: Span[] = [];

  surfaces.forEach((surface, index) => {
    if (!surface) return;
    let from = 0;
    while (from <= text.length - surface.length) {
      const at = text.indexOf(surface, from);
      if (at === -1) break;
      const end = at + surface.length;
      let overlaps = false;
      for (let i = at; i < end; i++) {
        if (used[i]) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        for (let i = at; i < end; i++) used[i] = true;
        spans.push({ start: at, end, index });
        break;
      }
      from = at + 1;
    }
  });

  return spans.sort((a, b) => a.start - b.start);
}

export function HighlightedLine({ text, surfaces }: { text: string; surfaces: string[] }) {
  const spans = findSpans(text, surfaces);
  if (spans.length === 0) return null;

  const nodes: ReactNode[] = [];
  let pos = 0;
  for (const span of spans) {
    if (span.start > pos) nodes.push(<span key={`t-${pos}`}>{text.slice(pos, span.start)}</span>);
    nodes.push(
      <mark
        key={`m-${span.start}`}
        className="rounded-sm bg-accent-soft px-0.5 text-fg ring-1 ring-accent/35"
      >
        {text.slice(span.start, span.end)}
        <sup className="ml-0.5 font-sans text-[10px] font-semibold text-accent">{span.index + 1}</sup>
      </mark>,
    );
    pos = span.end;
  }
  if (pos < text.length) nodes.push(<span key={`t-${pos}`}>{text.slice(pos)}</span>);

  return <p className="font-jp text-lg leading-[1.9] tracking-wide text-fg-soft">{nodes}</p>;
}
