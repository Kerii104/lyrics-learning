import assert from "node:assert/strict";
import { test } from "node:test";

import { analyzedRuns, toggleSelection } from "../src/lib/client/selection";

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

test("analyzedRuns: không có dòng nào đã dịch thì trả về rỗng", () => {
  assert.deepEqual(analyzedRuns(5, new Set()), []);
});

test("analyzedRuns: gộp các dòng đã dịch liền kề thành từng khoảng", () => {
  assert.deepEqual(analyzedRuns(8, new Set([0, 1, 2, 4, 5, 7])), [
    { start: 0, end: 2 },
    { start: 4, end: 5 },
    { start: 7, end: 7 },
  ]);
  // Hai khoảng chỉ cách nhau một dòng chưa dịch vẫn tách đôi.
  assert.deepEqual(analyzedRuns(4, new Set([0, 2])), [
    { start: 0, end: 0 },
    { start: 2, end: 2 },
  ]);
});

test("analyzedRuns: khoảng chạm đầu và cuối bài", () => {
  assert.deepEqual(analyzedRuns(3, new Set([0, 1, 2])), [{ start: 0, end: 2 }]);
  assert.deepEqual(analyzedRuns(4, new Set([2, 3])), [{ start: 2, end: 3 }]);
  assert.deepEqual(analyzedRuns(4, new Set([1])), [{ start: 1, end: 1 }]);
});

test("analyzedRuns: bỏ qua chỉ số ngoài phạm vi và bài rỗng", () => {
  assert.deepEqual(analyzedRuns(3, new Set([1, 5])), [{ start: 1, end: 1 }]);
  assert.deepEqual(analyzedRuns(0, new Set([0])), []);
});
