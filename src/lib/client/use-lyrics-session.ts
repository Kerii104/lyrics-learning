"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { analyzeLyrics, ApiError, fetchSong } from "@/lib/client/api";
import {
  emptySelection,
  selectWithCollapse,
  toggleSelection,
  type SelectionState,
} from "@/lib/client/selection";
import {
  clearSession,
  readSession,
  writeSession,
  type SessionSnapshot,
} from "@/lib/client/session-store";
import type { AiSettings } from "@/lib/client/settings";
import { readSongFromSearch, writeSongToUrl } from "@/lib/client/song-url";
import { getLyricLines } from "@/lib/lyrics/parse";
import type { AnalysisEntry, AnalyzeMeta, Language, LineAnalysis, Song } from "@/lib/types";

/** Số câu mỗi lần gọi AI và số yêu cầu chạy song song. */
const BATCH_SIZE = 4;
const CONCURRENCY = 2;

const resultKey = (language: Language, index: number) => `${language}:${index}`;

export interface LyricsSessionOptions {
  /** Gọi khi người dùng bấm phân tích (để màn hình nhỏ chuyển sang tab phân tích). */
  onSwitchToAnalysis?: () => void;
  /** Gọi khi một bài hát vừa được nạp thành công (để màn hình nhỏ quay về tab lời bài hát). */
  onSongApplied?: () => void;
}

/**
 * Toàn bộ trạng thái và logic của một phiên học: bài hát đang mở, các dòng được chọn,
 * kết quả phân tích theo từng ngôn ngữ, lỗi và trạng thái tải. Giao diện (App) chỉ việc
 * hiển thị những gì hook trả về và gọi các hàm hành động.
 */
export function useLyricsSession(language: Language, settings: AiSettings, options: LyricsSessionOptions = {}) {
  const { onSwitchToAnalysis, onSongApplied } = options;
  const [song, setSong] = useState<Song | null>(null);
  const [loadingSong, setLoadingSong] = useState(false);
  const [songError, setSongError] = useState<{ code: string; message: string } | null>(null);
  const [selection, setSelection] = useState<SelectionState>(emptySelection);
  const selected = selection.selected;
  const [results, setResults] = useState<Record<string, LineAnalysis>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<AnalyzeMeta | null>(null);
  const [globalError, setGlobalError] = useState<{ code: string; message: string; detail?: string } | null>(null);

  const runId = useRef(0);
  const lastClicked = useRef<number | null>(null);
  const songController = useRef<AbortController | null>(null);

  const lines = useMemo(() => (song ? getLyricLines(song.items) : []), [song]);

  useEffect(() => {
    return () => {
      songController.current?.abort();
    };
  }, []);

  const applySong = useCallback(
    (next: Song) => {
      runId.current += 1;
      lastClicked.current = null;
      setSong(next);
      setSelection(emptySelection());
      setResults({});
      setLoading({});
      setErrors({});
      setMeta(null);
      setGlobalError(null);
      onSongApplied?.();
    },
    [onSongApplied],
  );

  const loadSong = useCallback(
    async (id: string, title?: string) => {
      songController.current?.abort();
      const controller = new AbortController();
      songController.current = controller;
      setLoadingSong(true);
      setSongError(null);
      try {
        const loaded = await fetchSong(id, controller.signal, title);
        if (controller.signal.aborted) return;
        applySong(loaded);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setSongError({
          code: err instanceof ApiError ? err.code : "UNKNOWN",
          message: err instanceof Error ? err.message : "",
        });
      } finally {
        if (!controller.signal.aborted) setLoadingSong(false);
      }
    },
    [applySong],
  );

  /** Khôi phục phiên đã lưu (sau khi tải lại trang) mà không gọi lại API. */
  const restoreSession = useCallback(
    (snapshot: SessionSnapshot & { song: Song }) => {
      const lineCount = getLyricLines(snapshot.song.items).length;
      runId.current += 1;
      lastClicked.current = null;
      setSong(snapshot.song);
      setSelection({
        selected: snapshot.selected.filter((index) => index >= 0 && index < lineCount),
        collapsed: new Set(snapshot.collapsed),
      });
      setResults(snapshot.results);
      setLoading({});
      setErrors({});
      setMeta(null);
      setGlobalError(null);
      onSongApplied?.();
    },
    [onSongApplied],
  );

  /**
   * Khi trang vừa tải: khôi phục phiên để tải lại trang (F5) không mất bài hát đang mở
   * và các câu đã dịch. Bài hát lấy từ thanh địa chỉ, kết quả lấy từ sessionStorage.
   */
  const bootedRef = useRef(false);
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    const fromUrl = readSongFromSearch(window.location.search);
    const snapshot = readSession();
    if (fromUrl && snapshot?.song?.id === fromUrl.id) {
      // Cố ý setState trong effect: đây là lần khôi phục duy nhất khi trang vừa tải, phải đọc
      // sessionStorage sau khi hydrate nên không thể tính trong lần render đầu.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      restoreSession(snapshot as SessionSnapshot & { song: Song });
    } else if (fromUrl) {
      // Chưa có bản lưu (ví dụ mở liên kết ở tab mới): tải lại bài hát từ nguồn.
      void loadSong(fromUrl.id, fromUrl.title);
    } else if (snapshot?.song && snapshot.song.id === null) {
      // Bài dán thủ công không có id để ghi vào thanh địa chỉ nên chỉ khôi phục từ bản lưu.
      restoreSession(snapshot as SessionSnapshot & { song: Song });
    }
  }, [loadSong, restoreSession]);

  /**
   * Lưu phiên vào sessionStorage mỗi khi bài hát, lựa chọn hoặc kết quả thay đổi.
   * Lần chạy đầu tiên là trước khi phiên được khôi phục nên bỏ qua.
   */
  const bootingRef = useRef(true);
  useEffect(() => {
    if (bootingRef.current) {
      bootingRef.current = false;
      return;
    }
    if (!song) {
      clearSession();
      return;
    }
    writeSession({
      song,
      selected: selection.selected,
      results,
      collapsed: [...selection.collapsed],
    });
  }, [song, selection, results]);

  /** Ghi bài hát đang mở vào thanh địa chỉ; bỏ qua lần đầu khi bài hát đang được tải lại từ đó. */
  const urlSyncedRef = useRef(false);
  useEffect(() => {
    if (!urlSyncedRef.current) {
      urlSyncedRef.current = true;
      if (!song && readSongFromSearch(window.location.search)) return;
    }
    writeSongToUrl(song?.id ?? null, song?.title);
  }, [song]);

  /** Phân tích các dòng `indices` bằng ngôn ngữ `lang` (chia lô, chạy song song có giới hạn). */
  const runAnalysis = useCallback(
    async (indices: number[], lang: Language) => {
      if (!song || indices.length === 0) return;
      const currentSong = song;
      const allLines = getLyricLines(currentSong.items);
      const id = runId.current;

      setLoading((prev) => {
        const next = { ...prev };
        for (const index of indices) next[resultKey(lang, index)] = true;
        return next;
      });
      setErrors((prev) => {
        const next = { ...prev };
        for (const index of indices) delete next[resultKey(lang, index)];
        return next;
      });
      setGlobalError(null);

      const batches: number[][] = [];
      for (let i = 0; i < indices.length; i += BATCH_SIZE) {
        batches.push(indices.slice(i, i + BATCH_SIZE));
      }

      let cursor = 0;
      const worker = async () => {
        while (cursor < batches.length) {
          const batch = batches[cursor++];
          try {
            const response = await analyzeLyrics(
              {
                song: { title: currentSong.title, artist: currentSong.artist },
                lines: allLines,
                targets: batch,
                language: lang,
              },
              settings,
            );
            if (runId.current !== id) return;
            setResults((prev) => {
              const next = { ...prev };
              for (const [key, value] of Object.entries(response.results)) {
                next[resultKey(lang, Number(key))] = value;
              }
              return next;
            });
            setMeta(response.meta);
            if (response.error) {
              const code = response.error.code;
              setErrors((prev) => {
                const next = { ...prev };
                for (const index of batch) {
                  if (!response.results[String(index)]) next[resultKey(lang, index)] = code;
                }
                return next;
              });
            }
          } catch (err) {
            if (runId.current !== id) return;
            const code = err instanceof ApiError ? err.code : "UNKNOWN";
            const detail = err instanceof ApiError ? err.detail : undefined;
            const message = err instanceof Error ? err.message : "";
            // Lỗi cấu hình hiển thị một lần ở đầu bảng, không lặp lại trên từng câu.
            if (code === "AI_NOT_CONFIGURED" || code === "AI_AUTH") {
              setGlobalError({ code, message, detail });
            }
            setErrors((prev) => {
              const next = { ...prev };
              for (const index of batch) next[resultKey(lang, index)] = code;
              return next;
            });
          } finally {
            if (runId.current === id) {
              setLoading((prev) => {
                const next = { ...prev };
                for (const index of batch) delete next[resultKey(lang, index)];
                return next;
              });
            }
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, () => worker()));
    },
    [song, settings],
  );

  /** Khóa thẻ phân tích của một dòng ở ngôn ngữ đang xem. */
  const keyOf = useCallback((index: number) => resultKey(language, index), [language]);
  const hasResult = useCallback(
    (index: number) => Boolean(results[resultKey(language, index)]),
    [results, language],
  );

  /**
   * Đổi lựa chọn. Khi người dùng chọn thêm một câu chưa có phân tích thì các thẻ đã phân tích
   * tự thu gọn lại, để câu mới nổi bật khi dịch tiếp.
   */
  const setSelected = useCallback(
    (next: number[]) => {
      setSelection((prev) => selectWithCollapse(prev, next, keyOf, hasResult));
    },
    [keyOf, hasResult],
  );

  const toggleLine = useCallback(
    (index: number, shiftKey: boolean) => {
      // Phải đọc "điểm neo" trước khi gọi setState: hàm cập nhật chạy ở lần render sau,
      // lúc đó lastClicked.current đã bị ghi đè thành `index` và khoảng chọn sẽ bị thu về 1 dòng.
      const anchor = lastClicked.current;
      setSelection((prev) =>
        selectWithCollapse(prev, toggleSelection(prev.selected, index, anchor, shiftKey), keyOf, hasResult),
      );
      lastClicked.current = index;
    },
    [keyOf, hasResult],
  );

  /** Bật/tắt thu gọn thủ công cho thẻ phân tích của một dòng. */
  const toggleCollapsed = useCallback(
    (index: number) => {
      setSelection((prev) => {
        const key = resultKey(language, index);
        const collapsed = new Set(prev.collapsed);
        if (collapsed.has(key)) collapsed.delete(key);
        else collapsed.add(key);
        return { selected: prev.selected, collapsed };
      });
    },
    [language],
  );

  /**
   * Các dòng đã có phân tích ở ngôn ngữ đang xem, kể cả dòng không còn được chọn:
   * bảng lời bài hát dùng tập này để đánh dấu những câu đã được dịch.
   */
  const analyzed = useMemo(() => {
    const prefix = `${language}:`;
    return new Set(
      Object.keys(results)
        .filter((key) => key.startsWith(prefix))
        .map((key) => Number(key.slice(prefix.length))),
    );
  }, [results, language]);

  /** Các dòng đang chọn có thẻ phân tích đang thu gọn (ở ngôn ngữ đang xem). */
  const collapsed = useMemo(
    () => new Set(selected.filter((index) => selection.collapsed.has(resultKey(language, index)))),
    [selected, selection.collapsed, language],
  );

  const pending = useMemo(
    () => selected.filter((index) => !results[resultKey(language, index)] && !loading[resultKey(language, index)]),
    [selected, results, loading, language],
  );

  const anyLoading = useMemo(
    () => selected.some((index) => loading[resultKey(language, index)]),
    [selected, loading, language],
  );

  const analyzeSelected = useCallback(() => {
    if (pending.length > 0) {
      onSwitchToAnalysis?.();
      void runAnalysis(pending, language);
    }
  }, [pending, language, runAnalysis, onSwitchToAnalysis]);

  const analyzeOne = useCallback(
    (index: number) => {
      setSelection((prev) =>
        selectWithCollapse(
          prev,
          prev.selected.includes(index) ? prev.selected : [...prev.selected, index].sort((a, b) => a - b),
          keyOf,
          hasResult,
        ),
      );
      onSwitchToAnalysis?.();
      if (!results[resultKey(language, index)] && !loading[resultKey(language, index)]) {
        void runAnalysis([index], language);
      }
    },
    [keyOf, hasResult, language, results, loading, runAnalysis, onSwitchToAnalysis],
  );

  const prefetchLanguage = useCallback(
    (nextLang: Language) => {
      const viewed = selected.filter((index) => results[resultKey(language, index)]);
      const missing = viewed.filter((index) => !results[resultKey(nextLang, index)]);
      if (missing.length > 0) void runAnalysis(missing, nextLang);
    },
    [selected, results, language, runAnalysis],
  );

  const entries: AnalysisEntry[] = useMemo(
    () =>
      selected.map((index) => ({
        index,
        text: lines[index] ?? "",
        analysis: results[resultKey(language, index)],
        loading: Boolean(loading[resultKey(language, index)]),
        errorCode: errors[resultKey(language, index)],
      })),
    [selected, lines, results, loading, errors, language],
  );

  return {
    song,
    setSong,
    lines,
    loadingSong,
    songError,
    selected,
    setSelected,
    analyzed,
    collapsed,
    toggleCollapsed,
    pendingCount: pending.length,
    anyLoading,
    meta,
    globalError,
    setGlobalError,
    entries,
    applySong,
    loadSong,
    toggleLine,
    analyzeSelected,
    analyzeOne,
    prefetchLanguage,
  };
}
