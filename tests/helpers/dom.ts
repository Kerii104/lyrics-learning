import { JSDOM } from "jsdom";

/**
 * Môi trường DOM tối thiểu (jsdom) cho kiểm thử hook React.
 *
 * Phải được import TRƯỚC `react-dom/client`: thư viện này kiểm tra `window`/`document`
 * ngay khi được nạp. Vì vậy các file kiểm thử dùng hook phải đặt dòng
 * `import "./helpers/dom";` lên đầu file.
 */

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});

type Globals = Record<string, unknown>;
const globals = globalThis as unknown as Globals;
const win = dom.window as unknown as Globals;

globals.window = dom.window;
globals.document = dom.window.document;

// Chép các API chỉ có trên trình duyệt (HTMLElement, getComputedStyle, requestAnimationFrame…)
// sang global; những gì Node đã có (fetch, Response, setTimeout…) thì giữ nguyên của Node.
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (key in globals) continue;
  try {
    Object.defineProperty(globalThis, key, {
      value: win[key],
      configurable: true,
      writable: true,
    });
  } catch {
    // Một số thuộc tính chỉ đọc được trong ngữ cảnh của window: bỏ qua.
  }
}

// Cho phép dùng `act()` của React mà không in cảnh báo.
globals.IS_REACT_ACT_ENVIRONMENT = true;

/** Dọn DOM giữa các bài kiểm thử (mỗi bài tự tạo và gỡ container của mình). */
export function resetDom(): void {
  dom.window.document.body.replaceChildren();
}
