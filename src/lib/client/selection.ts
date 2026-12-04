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

/** Trạng thái chọn dòng của phiên học, kèm các thẻ phân tích đang được thu gọn. */
export interface SelectionState {
  /** Các chỉ số dòng đang được chọn, sắp xếp tăng dần. */
  selected: number[];
  /** Khóa của các thẻ phân tích đang thu gọn (ví dụ `vi:3`). */
  collapsed: ReadonlySet<string>;
}

export function emptySelection(): SelectionState {
  return { selected: [], collapsed: new Set() };
}

/**
 * Cập nhật lựa chọn và tự thu gọn các thẻ đã có phân tích khi người dùng chọn thêm một câu
 * chưa có phân tích: nhờ vậy khi dịch tiếp, những câu đã dịch lùi lại thành một dòng ngắn
 * và câu mới nổi bật. `keyOf` tạo khóa thẻ theo ngôn ngữ đang xem, `hasResult` cho biết câu
 * đó đã có phân tích ở ngôn ngữ đó hay chưa.
 */
export function selectWithCollapse(
  prev: SelectionState,
  nextSelected: number[],
  keyOf: (index: number) => string,
  hasResult: (index: number) => boolean,
): SelectionState {
  const added = nextSelected.filter((index) => !prev.selected.includes(index));
  if (!added.some((index) => !hasResult(index))) {
    return { selected: nextSelected, collapsed: prev.collapsed };
  }
  // Thu gọn mọi thẻ đã có phân tích trong lựa chọn mới (kể cả câu vừa được chọn lại).
  const collapsed = new Set(prev.collapsed);
  for (const index of nextSelected) {
    if (hasResult(index)) collapsed.add(keyOf(index));
  }
  return { selected: nextSelected, collapsed };
}
