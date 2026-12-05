import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UtaKaisetsu 歌解説",
    short_name: "UtaKaisetsu",
    description: "Học tiếng Nhật qua lời bài hát",
    start_url: "/",
    display: "standalone",
    background_color: "#061218",
    theme_color: "#061218",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
