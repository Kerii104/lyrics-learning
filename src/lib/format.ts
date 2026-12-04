import type { Dict } from "@/lib/i18n";
import type { LineAnalysis } from "@/lib/types";

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function jishoUrl(word: string): string {
  return `https://jisho.org/search/${encodeURIComponent(word)}`;
}

/** Sao chép văn bản, có phương án dự phòng khi trình duyệt chặn Clipboard API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // rơi xuống phương án dự phòng
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Xuất một câu phân tích thành Markdown để lưu vào sổ tay. */
export function analysisToMarkdown(analysis: LineAnalysis, dict: Dict): string {
  const out: string[] = [`### ${analysis.original}`, ""];

  if (analysis.kana) out.push(`- Kana: ${analysis.kana}`);
  if (analysis.romaji) out.push(`- Romaji: ${analysis.romaji}`);
  out.push(`- **${dict.analysis.literal}:** ${analysis.literal}`);
  out.push(`- **${dict.analysis.natural}:** ${analysis.natural}`);
  if (analysis.contextNote) out.push(`- ${dict.analysis.context}: ${analysis.contextNote}`);
  out.push("");

  if (analysis.grammar.length > 0) {
    out.push(`**${dict.analysis.grammar}**`, "");
    analysis.grammar.forEach((g, i) => {
      const tags = [dict.levels[g.level], ...g.tags.map((tag) => dict.tags[tag])].join(" · ");
      out.push(`${i + 1}. **${g.pattern}** (${g.surface}) — ${tags}`);
      out.push(`   - ${dict.analysis.function}: ${g.meaning}`);
      if (g.nuance) out.push(`   - ${dict.analysis.nuance}: ${g.nuance}`);
      if (g.example) out.push(`   - ${dict.analysis.example}: ${g.example}`);
      if (g.levelNote) out.push(`   - ${dict.analysis.level}: ${g.levelNote}`);
    });
    out.push("");
  }

  if (analysis.vocab.length > 0) {
    out.push(`**${dict.analysis.vocab}**`, "");
    for (const v of analysis.vocab) {
      const form = v.dictionaryForm === v.surface ? v.surface : `${v.surface} → ${v.dictionaryForm}`;
      const reading = v.reading ? ` (${v.reading})` : "";
      out.push(`- **${form}**${reading} — ${dict.pos[v.pos]} · ${dict.levels[v.level]}: ${v.meaning}`);
      if (v.note) out.push(`  - ${dict.analysis.note}: ${v.note}`);
      if (v.levelNote) out.push(`  - ${dict.analysis.level}: ${v.levelNote}`);
    }
    out.push("");
  }

  if (analysis.notes.length > 0) {
    out.push(`**${dict.analysis.notes}**`, "");
    for (const note of analysis.notes) {
      out.push(`- [${dict.noteTypes[note.type]}] ${note.text}`);
    }
    out.push("");
  }

  return out.join("\n").trimEnd();
}
