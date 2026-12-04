import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "UtaKaisetsu 歌解説 — Học tiếng Nhật qua lời bài hát",
  description:
    "Tìm lời bài hát tiếng Nhật, chọn câu và nhận phân tích ngữ pháp, từ vựng, sắc thái và cấp độ JLPT bằng AI.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#090d18" },
    { media: "(prefers-color-scheme: light)", color: "#f4f6fb" },
  ],
};

/** Chạy trước khi vẽ để tránh nhấp nháy theme; mặc định dark mode. */
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('uk-theme');var d=t?t==='dark':true;document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){document.documentElement.classList.add('dark');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-bg text-fg antialiased">{children}</body>
    </html>
  );
}
