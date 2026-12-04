import type { LyricItem } from "@/lib/types";

/**
 * Tách lời bài hát thô thành danh sách dòng có phân loại:
 *  - "line": dòng lyric người dùng chọn được để phân tích.
 *  - "section": nhãn đoạn nhạc ([Verse 1], [サビ], [間奏]…).
 *  - "credit": dòng ghi công (作詞：…, Lyrics by …).
 */

/** Lưu ý: trong regex JavaScript, `]` phải được escape bên trong character class. */
const SECTION_RE = /^[[［【]\s*([^\]］】]+?)\s*[\]］】]$/;
/** Thẻ metadata của định dạng LRC: [ar:…], [ti:…], [offset:…]… */
const LRC_TAG_RE = /^(ar|ti|al|au|by|offset|length|re|ve|la|encoding):/i;
const TIMESTAMP_RE = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g;
const CREDIT_RE =
  /^(作詞|作詞・作曲|作詞作曲|詞|作曲|編曲|編|補編曲|ストリングス編曲|Producer|Produced by|Lyrics|Words|Music|Composer|Lyricist|Arrangement|Arranged by)\s*[:：]/i;
const SYMBOLS_ONLY_RE = /^[\s\-=~～*・.。,、…‥♪♫♬'"`^_/\\|<>()（）【】[\]]+$/;

export function stripLrcTimestamps(line: string): string {
  return line.replace(TIMESTAMP_RE, "").trim();
}

export function parseLyrics(raw: string): LyricItem[] {
  const items: LyricItem[] = [];

  for (const rawLine of raw.replace(/\r\n?/g, "\n").split("\n")) {
    const line = stripLrcTimestamps(rawLine).trim();
    if (!line) continue;

    const section = line.match(SECTION_RE);
    if (section) {
      const label = section[1].trim();
      if (!label || LRC_TAG_RE.test(label)) continue;
      items.push({ type: "section", text: label });
      continue;
    }

    if (SYMBOLS_ONLY_RE.test(line)) continue;
    if (CREDIT_RE.test(line)) {
      items.push({ type: "credit", text: line });
      continue;
    }
    items.push({ type: "line", text: line });
  }

  return items;
}

/** Chỉ lấy các dòng chọn được (bỏ nhãn đoạn và dòng ghi công). */
export function getLyricLines(items: LyricItem[]): string[] {
  return items.filter((item) => item.type === "line").map((item) => item.text);
}
