"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Đọc/ghi một giá trị chuỗi trong localStorage mà không gây hydration mismatch
 * và không cần `useEffect` (dùng `useSyncExternalStore`).
 * Server luôn thấy `fallback`; trình duyệt thấy giá trị đã lưu.
 */

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) listener();
}

export function useLocalStorage(key: string, fallback: string): [string, (value: string) => void] {
  const subscribe = useCallback(
    (listener: () => void) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === key) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );

  const getSnapshot = useCallback(() => {
    try {
      return window.localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  }, [key, fallback]);

  const getServerSnapshot = useCallback(() => fallback, [fallback]);

  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setValue = useCallback(
    (next: string) => {
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Trình duyệt chặn localStorage → chỉ cập nhật trong phiên hiện tại.
      }
      emitChange();
    },
    [key],
  );

  return [value, setValue];
}
