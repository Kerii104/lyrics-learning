"use client";

import type { FuriganaSegment } from "@/lib/types";

/** Hiển thị một câu kèm furigana. Khi `show` tắt, chỉ hiện văn bản gốc. */
export function Ruby({ segments, show }: { segments: FuriganaSegment[]; show: boolean }) {
  return (
    <>
      {segments.map((segment, index) =>
        show && segment.reading ? (
          <ruby key={index} className="mx-[0.02em]">
            {segment.base}
            <rp>(</rp>
            <rt>{segment.reading}</rt>
            <rp>)</rp>
          </ruby>
        ) : (
          <span key={index}>{segment.base}</span>
        ),
      )}
    </>
  );
}
