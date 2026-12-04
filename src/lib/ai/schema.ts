import { z } from "zod";

import { JLPT_LEVELS, NOTE_TYPES, PARTS_OF_SPEECH, STYLE_TAGS } from "@/lib/types";

/**
 * JSON Schema gửi cho nhà cung cấp AI (Gemini / OpenAI / Anthropic).
 *
 * Cố ý chỉ dùng tập con của JSON Schema mà cả ba nhà cung cấp đều hỗ trợ:
 * object / array / string / integer, `required` đầy đủ, `additionalProperties: false`,
 * không dùng union hay $ref. Mọi trường luôn hiện diện; danh sách rỗng thay cho null.
 */
export const ANALYSIS_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["lines"],
  properties: {
    lines: {
      type: "array",
      description: "Exactly one object per TARGET line, in the same order as the input.",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "index",
          "original",
          "furigana",
          "kana",
          "romaji",
          "literal",
          "natural",
          "contextNote",
          "level",
          "grammar",
          "vocab",
          "notes",
        ],
        properties: {
          index: {
            type: "integer",
            description: "The line number of the target line exactly as shown in the input.",
          },
          original: {
            type: "string",
            description: "The target line copied character-for-character.",
          },
          furigana: {
            type: "array",
            description:
              "Segments covering the whole line in order. Concatenating every base reproduces original exactly, including punctuation and spaces.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["base", "reading"],
              properties: {
                base: { type: "string", description: "A verbatim piece of the original line." },
                reading: {
                  type: "string",
                  description:
                    "Hiragana reading of the kanji inside base (no okurigana). Empty string when base contains no kanji.",
                },
              },
            },
          },
          kana: {
            type: "string",
            description:
              "The complete line in kana: kanji replaced by hiragana, katakana kept. Empty string if the line is not Japanese.",
          },
          romaji: {
            type: "string",
            description: "Hepburn romanization of kana (particles は=wa, へ=e, を=o).",
          },
          literal: {
            type: "string",
            description: "Close translation that mirrors the Japanese structure.",
          },
          natural: {
            type: "string",
            description: "Natural, idiomatic translation that fits the song's context and tone.",
          },
          contextNote: {
            type: "string",
            description:
              "How the line connects to surrounding lines, omitted subject, who is speaking. Empty string if nothing notable.",
          },
          level: {
            type: "string",
            enum: [...JLPT_LEVELS],
            description: "Overall JLPT difficulty of the line (level of its hardest item).",
          },
          grammar: {
            type: "array",
            description: "1-5 grammar points that carry meaning or nuance.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["pattern", "surface", "level", "levelNote", "tags", "meaning", "nuance", "example"],
              properties: {
                pattern: {
                  type: "string",
                  description: 'Standard pattern form using ～, for example "～てしまう".',
                },
                surface: {
                  type: "string",
                  description: "Verbatim quote of the pattern as it appears in the target line.",
                },
                level: { type: "string", enum: [...JLPT_LEVELS] },
                levelNote: {
                  type: "string",
                  description: "Short justification of the level, or empty string.",
                },
                tags: {
                  type: "array",
                  description: "Register / style labels.",
                  items: { type: "string", enum: [...STYLE_TAGS] },
                },
                meaning: { type: "string", description: "Function of the pattern." },
                nuance: {
                  type: "string",
                  description: "Emotional tone, register, contrast with similar patterns.",
                },
                example: {
                  type: "string",
                  description: "A short everyday Japanese sentence (not from the song) with its translation.",
                },
              },
            },
          },
          vocab: {
            type: "array",
            description: "2-8 important words, compounds, idioms or collocations.",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "surface",
                "dictionaryForm",
                "reading",
                "pos",
                "meaning",
                "level",
                "levelNote",
                "note",
              ],
              properties: {
                surface: { type: "string", description: "Verbatim quote from the target line." },
                dictionaryForm: { type: "string", description: "Dictionary form of the word." },
                reading: { type: "string", description: "Kana reading of the dictionary form." },
                pos: { type: "string", enum: [...PARTS_OF_SPEECH] },
                meaning: { type: "string", description: "Meaning in this context." },
                level: { type: "string", enum: [...JLPT_LEVELS] },
                levelNote: { type: "string", description: "Short justification of the level, or empty string." },
                note: {
                  type: "string",
                  description: "Usage, collocation, nuance, common confusions.",
                },
              },
            },
          },
          notes: {
            type: "array",
            description: "0-4 notes about lyric-specific phenomena. Empty array if nothing notable.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["type", "text"],
              properties: {
                type: { type: "string", enum: [...NOTE_TYPES] },
                text: { type: "string", description: "Explanation of the phenomenon." },
              },
            },
          },
        },
      },
    },
  },
};

/* ---------- Zod schema (kiểm tra dữ liệu trả về) ---------- */

export const FuriganaSegmentSchema = z.object({
  base: z.string(),
  reading: z.string(),
});

export const GrammarPointSchema = z.object({
  pattern: z.string(),
  surface: z.string(),
  level: z.enum(JLPT_LEVELS),
  levelNote: z.string(),
  tags: z.array(z.enum(STYLE_TAGS)),
  meaning: z.string(),
  nuance: z.string(),
  example: z.string(),
});

export const VocabItemSchema = z.object({
  surface: z.string(),
  dictionaryForm: z.string(),
  reading: z.string(),
  pos: z.enum(PARTS_OF_SPEECH),
  meaning: z.string(),
  level: z.enum(JLPT_LEVELS),
  levelNote: z.string(),
  note: z.string(),
});

export const LyricNoteSchema = z.object({
  type: z.enum(NOTE_TYPES),
  text: z.string(),
});

export const LineAnalysisSchema = z.object({
  index: z.number().int(),
  original: z.string(),
  furigana: z.array(FuriganaSegmentSchema),
  kana: z.string(),
  romaji: z.string(),
  literal: z.string(),
  natural: z.string(),
  contextNote: z.string(),
  level: z.enum(JLPT_LEVELS),
  grammar: z.array(GrammarPointSchema),
  vocab: z.array(VocabItemSchema),
  notes: z.array(LyricNoteSchema),
});

export const AnalysisResponseSchema = z.object({
  lines: z.array(LineAnalysisSchema),
});
