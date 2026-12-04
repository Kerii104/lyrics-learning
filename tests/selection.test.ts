import assert from "node:assert/strict";
import { test } from "node:test";

import { selectWithCollapse, toggleSelection } from "../src/lib/client/selection";

test("click thường: bật/tắt một dòng và giữ thứ tự tăng dần", () => {
  assert.deepEqual(toggleSelection([], 3, null, false), [3]);
  assert.deepEqual(toggleSelection([3], 1, 3, false), [1, 3]);
  assert.deepEqual(toggleSelection([1, 3], 3, 1, false), [1]);
});

test("shift + click: chọn khoảng liền kề từ điểm neo", () => {
  assert.deepEqual(toggleSelection([0], 2, 0, true), [0, 1, 2]);
  assert.deepEqual(toggleSelection([4], 1, 4, true), [1, 2, 3, 4]);
  assert.deepEqual(toggleSelection([1, 2], 0, 2, true), [0, 1, 2]);
});

test("shift + click khi chưa có điểm neo: coi như click thường", () => {
  assert.deepEqual(toggleSelection([], 5, null, true), [5]);
});

test("shift + click vào chính dòng neo: không làm mất lựa chọn", () => {
  assert.deepEqual(toggleSelection([2], 2, 2, true), [2]);
});

const keyOf = (index: number) => `vi:${index}`;
const done = (...indices: number[]) => (index: number) => indices.includes(index);
const state = (selected: number[], collapsed: string[] = []) => ({
  selected,
  collapsed: new Set(collapsed),
});

test("selectWithCollapse: chọn thêm câu chưa dịch thì các thẻ đã dịch được thu gọn", () => {
  const next = selectWithCollapse(state([0, 1]), [0, 1, 2], keyOf, done(0, 1));
  assert.deepEqual(next.selected, [0, 1, 2]);
  assert.deepEqual([...next.collapsed].sort(), ["vi:0", "vi:1"]);
});

test("selectWithCollapse: chỉ thu gọn những câu đã có phân tích", () => {
  const next = selectWithCollapse(state([0, 1, 2]), [0, 1, 2, 3], keyOf, done(1, 2));
  assert.deepEqual([...next.collapsed].sort(), ["vi:1", "vi:2"]);
});

test("selectWithCollapse: chọn lại câu đã dịch hoặc bỏ chọn thì không thu gọn", () => {
  const prev = state([0, 1], ["vi:0"]);
  assert.equal(selectWithCollapse(prev, [0, 1, 2], keyOf, done(0, 1, 2)).collapsed, prev.collapsed);
  assert.equal(selectWithCollapse(prev, [0], keyOf, done(0, 1)).collapsed, prev.collapsed);
});

test("selectWithCollapse: giữ nguyên các thẻ đã thu gọn từ trước", () => {
  const next = selectWithCollapse(state([0, 1, 2], ["vi:2"]), [0, 1, 2, 3], keyOf, done(0, 2));
  assert.deepEqual([...next.collapsed].sort(), ["vi:0", "vi:2"]);
});

test("selectWithCollapse: bỏ chọn hết rồi chọn lại nhiều câu: thẻ đã dịch cũng được thu gọn", () => {
  const next = selectWithCollapse(state([]), [0, 1, 2, 3], keyOf, done(0, 1));
  assert.deepEqual([...next.collapsed].sort(), ["vi:0", "vi:1"]);
});

test("selectWithCollapse: chọn tất cả khi chưa dịch câu nào thì không có thẻ thu gọn", () => {
  const next = selectWithCollapse(state([]), [0, 1, 2], keyOf, done());
  assert.deepEqual(next.selected, [0, 1, 2]);
  assert.equal(next.collapsed.size, 0);
});
