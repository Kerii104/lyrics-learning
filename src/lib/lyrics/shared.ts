/**
 * Phần dùng chung cho các nguồn lời bài hát: lỗi có mã và hàm gọi HTTP có timeout + cache.
 * Mọi nguồn đều được máy chủ gọi gián tiếp (proxy) để tránh CORS, che header User-Agent
 * và tận dụng Next.js Data Cache.
 */

export type LyricsErrorCode = "LYRICS_NOT_FOUND" | "LYRICS_TIMEOUT" | "LYRICS_UPSTREAM";

export class LyricsError extends Error {
  readonly code: LyricsErrorCode;
  readonly status: number;
  readonly detail?: string;

  constructor(code: LyricsErrorCode, message: string, detail?: string) {
    super(message);
    this.name = "LyricsError";
    this.code = code;
    this.status = code === "LYRICS_NOT_FOUND" ? 404 : code === "LYRICS_TIMEOUT" ? 504 : 502;
    this.detail = detail;
  }
}

/** VocaDB yêu cầu một User-Agent riêng để dễ nhận diện nguồn truy cập. */
export const USER_AGENT =
  process.env.LYRICS_USER_AGENT ||
  process.env.LRCLIB_USER_AGENT ||
  "UtaKaisetsu/1.0 (+https://github.com/uta-kaisetsu/uta-kaisetsu)";

const TIMEOUT_MS = 12_000;

export interface UpstreamOptions {
  /** Tên nguồn hiển thị trong thông báo lỗi. */
  label: string;
  accept: string;
  /** Thời gian cache (giây) của Next.js Data Cache. */
  revalidate: number;
}

/** GET có timeout; trả về null khi nguồn trả 404. */
export async function fetchUpstream(url: string, options: UpstreamOptions): Promise<Response | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: options.accept },
      next: { revalidate: options.revalidate },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new LyricsError(
      isTimeout ? "LYRICS_TIMEOUT" : "LYRICS_UPSTREAM",
      isTimeout
        ? "Nguồn lời bài hát phản hồi quá chậm."
        : `Không thể kết nối tới nguồn lời bài hát (${options.label}).`,
      err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    );
  }

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new LyricsError(
      "LYRICS_UPSTREAM",
      `Nguồn lời bài hát (${options.label}) trả về lỗi.`,
      `HTTP ${res.status}`,
    );
  }
  return res;
}
