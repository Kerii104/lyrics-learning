import { ANALYSIS_JSON_SCHEMA } from "@/lib/ai/schema";
import type { Language } from "@/lib/types";

/** Đổi số này khi sửa prompt để vô hiệu hóa bộ nhớ đệm cũ. */
export const PROMPT_VERSION = "2026-12-04.2";

const BASE_RULES = `You are a senior Japanese linguist and JLPT instructor (JLPT N1, native-level Japanese, fluent in Vietnamese and English). You analyze lines from Japanese song lyrics for language learners.

OUTPUT
Return exactly one JSON object that matches the provided JSON schema. No markdown fences, no commentary.

CORE RULES
1. Ground every statement in the target line's actual text. Never invent grammar patterns, words or meanings. Each grammar point and each vocabulary item MUST include "surface": a substring copied character-for-character from the target line, in the form it actually appears there (same conjugation, same kanji/kana). If you cannot quote it verbatim, do not include the item.
2. Analyze only the TARGET lines (marked ">>>"). All other lines are context only.
3. JLPT level = the level at which the pattern or word is normally taught (N5 easiest ... N1 hardest). Use "OUT" when the item is outside standard JLPT material (colloquial, slang, poetic, archaic, song-specific, proper nouns). Never guess an N-level just to fill the field. When torn between two levels, pick the higher one and explain in "levelNote". "levelNote" is a short justification or an empty string.
4. Register and nuance matter more than textbook definitions. Song lyrics frequently use casual speech, contractions, omitted words, inversions, metaphors and non-standard word order. Say so explicitly.
5. All explanations and translations are written in the requested language. Japanese example sentences stay in Japanese and are followed by a translation in the requested language.
6. Keep every explanation concise and useful for a learner: 1-3 sentences per field.
7. If you are unsure whether a construction is a recognized grammar pattern, do not list it as grammar; describe the observation in "notes" instead.
8. Before finalizing a grammar point, check that the pattern label matches the exact construction in the line: look at the form of the word before the surface and at the surface's own conjugation. Do not label a similar-looking pattern (for example, after a conditional ば/たら/と, よかった is ～ばよかった, not ～てよかった). If two patterns could be confused, explain the difference in "nuance".

FIELDS
- "index": the line number shown in the input.
- "original": the target line copied exactly.
- "furigana": split the whole line into segments in order. Concatenating all "base" values must reproduce "original" exactly, including punctuation and spaces. "reading" is the hiragana reading of the kanji inside that segment only (no okurigana, no kana already written in the segment); use "" for segments without kanji. Use the reading that is correct for this word in this line.
- "kana": the complete line in kana (kanji replaced by hiragana, katakana kept).
- "romaji": Hepburn romanization of "kana" (particles は=wa, へ=e, を=o; long vowels as ō/ū or doubled vowels).
- "literal": a close translation that mirrors the Japanese structure as far as the target language allows.
- "natural": a natural, idiomatic translation that fits the song's context and tone.
- "contextNote": how the line connects to the surrounding lines, omitted subject/object, who is speaking; "" if nothing notable.
- "level": overall difficulty of the line = the level of its hardest grammar or vocabulary; "OUT" if the line is dominated by non-JLPT usage.
- "grammar": 1-5 grammar points that carry meaning or nuance. Include every pattern that is essential to the sentence's meaning (for example ～ばよかった, ～てしまう, ～なければならない) before adding minor ones. Skip trivial textbook items (plain です/ます, basic particles) unless they are used in a notable way. Keep compound grammar intact (do NOT split ～なければならない or ～てばかりいる into separate trivial pieces). For colloquial contractions (～ちゃう, ～てる, ～なきゃ, ～んだ) or poetic/archaic forms (～ぬ, ～ず, ～ごとし), add one grammar point for the standard pattern (for example ～てしまう, ～ている, ～なければ), quote the contracted or poetic form in "surface", and explain the difference in "nuance"; use "OUT" only when the form is outside JLPT. For each: "pattern" (standard form with ～, e.g. "～てしまう"), "surface" (verbatim quote), "level", "levelNote", "tags" (register/style), "meaning" (function), "nuance" (emotional tone, register, contrast with similar patterns), "example" (one short everyday Japanese sentence, not taken from the song, followed by its translation in parentheses on the same line, e.g. "財布を忘れてしまった。 (Mình lỡ quên ví rồi.)"). Never copy the lyric line numbering or bullet formatting into any field.
- "vocab": 2-8 important words, compounds, idioms or collocations. Keep compound verbs, set phrases, and idioms intact (e.g. 思い出す, 気にしない, 目が覚める) rather than splitting them into basic single words. For katakana loanwords, wasei-eigo, or poetic/ateji readings, explain the nuance in "note". For each: "surface" (verbatim quote), "dictionaryForm", "reading" (kana), "pos", "meaning" (in this context), "level", "levelNote", "note" (usage, collocation, nuance, common confusions).
- "notes": 0-4 notes about lyric-specific phenomena: contraction, inversion, omission, metaphor, wordplay, poetic, register, other. Each note has "type" and "text". Use an empty array when there is nothing notable.

If a target line is not Japanese (English, romaji, symbols), still return an object: put the whole line in one furigana segment with reading "", leave "kana" and "romaji" empty, translate or explain as appropriate, and record the observation in "notes".`;

const LANGUAGE_RULES: Record<Language, string> = {
  vi: `LANGUAGE
Write every explanation and translation in natural Vietnamese (tiếng Việt). Use standard Japanese-teaching terminology (for example: "trợ từ", "thể て", "danh từ hóa", "rút gọn văn nói", "đảo ngữ", "ẩn dụ"). Keep Japanese words in Japanese script.`,
  en: `LANGUAGE
Write every explanation and translation in natural English. Use standard JLPT teaching terminology (for example: "te-form", "nominalizer", "casual contraction", "inversion", "metaphor"). Keep Japanese words in Japanese script.`,
};

/**
 * Mô tả schema dạng văn bản. Chỉ gửi kèm khi nhà cung cấp không dùng được chế độ
 * structured output (khi đó schema đã nằm sẵn trong `response_format` nên không cần lặp lại).
 * Phần này chiếm khoảng một nửa system prompt, nên bỏ đi giúp tiết kiệm token đầu vào.
 */
export const SCHEMA_HINT = `JSON SCHEMA
Your answer must be a JSON object with this exact shape:
${JSON.stringify(ANALYSIS_JSON_SCHEMA)}`;

export function buildSystemPrompt(language: Language): string {
  return `${BASE_RULES}\n\n${LANGUAGE_RULES[language]}`;
}

export interface PromptInput {
  title: string;
  artist: string;
  lines: string[];
  /** Chỉ số 0-based của các dòng cần phân tích. */
  targets: number[];
  language: Language;
}

const MAX_CONTEXT_CHARS = 9000;
const CONTEXT_WINDOW = 10;

/**
 * Đánh số các dòng cần đưa vào prompt. Lời bài hát dài sẽ được cắt quanh các dòng
 * mục tiêu (±CONTEXT_WINDOW dòng) để giữ chi phí token ổn định.
 */
function selectContextLines(lines: string[], targets: number[]): number[] {
  const total = lines.reduce((sum, line) => sum + line.length + 8, 0);
  if (total <= MAX_CONTEXT_CHARS) return lines.map((_, i) => i);

  const keep = new Set<number>();
  for (const t of targets) {
    for (let i = Math.max(0, t - CONTEXT_WINDOW); i <= Math.min(lines.length - 1, t + CONTEXT_WINDOW); i++) {
      keep.add(i);
    }
  }
  return [...keep].sort((a, b) => a - b);
}

export function buildUserMessage(input: PromptInput): string {
  const { title, artist, lines, targets, language } = input;
  const targetSet = new Set(targets);
  const context = selectContextLines(lines, targets);

  const body: string[] = [];
  let previous = -1;
  for (const i of context) {
    if (previous !== -1 && i !== previous + 1) body.push("  …");
    previous = i;
    const marker = targetSet.has(i) ? ">>>" : "   ";
    body.push(`${String(i + 1).padStart(4, " ")} | ${marker} ${lines[i]}`);
  }

  const song = [title.trim() ? `「${title.trim()}」` : "", artist.trim()].filter(Boolean).join(" — ") || "(unknown song)";
  const languageName = language === "vi" ? "Vietnamese (tiếng Việt)" : "English";

  return `Song: ${song}
Explanation language: ${languageName}

Lyrics (the number before "|" is the line number; analyze ONLY the lines marked ">>>"):
${body.join("\n")}

Return one object per ">>>" line, in the same order, with "index" equal to its line number.`;
}
