/**
 * Logic chọn dòng lyric (thuần, không phụ thuộc React).
 *
 * `anchor` là chỉ số dòng được click gần nhất (trước lần click hiện tại).
 * Hàm trả về danh sách chỉ số đã chọn, luôn sắp xếp tăng dần và không trùng lặp.
 */
export function toggleSelection(
  prev: number[],
  index: number,
  anchor: number | null,
  shiftKey: boolean,
): number[] {
  if (shiftKey && anchor !== null) {
    const from = Math.min(anchor, index);
    const to = Math.max(anchor, index);
    const range = Array.from({ length: to - from + 1 }, (_, offset) => from + offset);
    return [...new Set([...prev, ...range])].sort((a, b) => a - b);
  }
  return prev.includes(index)
    ? prev.filter((value) => value !== index)
    : [...prev, index].sort((a, b) => a - b);
}

/** Một khoảng dòng liền kề (từ `start` đến `end`, tính theo chỉ số dòng 0-based). */
export interface LineRun {
  start: number;
  end: number;
}

/**
 * Gom các dòng đã có phân tích thành từng khoảng liền kề, để bảng lời bài hát có thể
 * thu gọn mỗi khoảng thành một hàng khi người dùng tiếp tục dịch những câu khác.
 * Chỉ số ngoài phạm vi `0..lineCount-1` được bỏ qua.
 */
export function analyzedRuns(lineCount: number, analyzed: ReadonlySet<number>): LineRun[] {
  const runs: LineRun[] = [];
  let start = -1;

  for (let index = 0; index < lineCount; index += 1) {
    if (analyzed.has(index)) {
      if (start < 0) start = index;
    } else if (start >= 0) {
      runs.push({ start, end: index - 1 });
      start = -1;
    }
  }
  if (start >= 0) runs.push({ start, end: lineCount - 1 });

  return runs;
}
