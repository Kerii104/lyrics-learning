import assert from "node:assert/strict";
import { test } from "node:test";

import { toggleSelection } from "../src/lib/client/selection";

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
