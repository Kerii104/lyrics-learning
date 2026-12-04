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
