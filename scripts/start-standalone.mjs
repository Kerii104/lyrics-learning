/**
 * Chạy bản build "standalone" (nhẹ, dùng cho Docker / production).
 *
 * `next start` không dùng được với `output: "standalone"`, nên script này:
 *   1. nạp biến môi trường từ `.env.local` / `.env.production` / `.env` của thư mục gốc
 *      (bản standalone tự đổi thư mục làm việc vào `.next/standalone`, nơi không có các file này),
 *   2. chép `public/` và `.next/static/` vào thư mục standalone,
 *   3. khởi động `.next/standalone/server.js`.
 *
 * Biến đã có sẵn trong môi trường (ví dụ truyền qua `docker -e`) luôn được ưu tiên.
 * Cổng/host cấu hình qua PORT và HOSTNAME (mặc định 3000, 0.0.0.0).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const standalone = path.join(root, ".next", "standalone");
const server = path.join(standalone, "server.js");

if (!fs.existsSync(server)) {
  console.error('Chưa có bản build standalone. Hãy chạy "npm run build" trước.');
  process.exit(1);
}

/** Đọc file .env đơn giản: KEY=VALUE, cho phép `export`, dấu nháy và chú thích. */
function parseEnvFile(content) {
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;

    let value = match[2];
    const quoted = value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0];
    if (quoted) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t").replace(/\\"/g, '"');
      }
    } else {
      const comment = value.indexOf(" #");
      if (comment >= 0) value = value.slice(0, comment);
      value = value.trim();
    }
    result[match[1]] = value;
  }
  return result;
}

// Thứ tự ưu tiên giống Next.js: file đặc thù môi trường trước, rồi mới tới `.env`.
for (const name of [".env.production.local", ".env.local", ".env.production", ".env"]) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) continue;
  for (const [key, value] of Object.entries(parseEnvFile(fs.readFileSync(file, "utf8")))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

// Thư mục làm việc của server là `.next/standalone`, nên đường dẫn tương đối phải quy về thư mục gốc.
const cacheDir = process.env.AI_CACHE_DIR?.trim();
if (!cacheDir) {
  process.env.AI_CACHE_DIR = path.join(root, ".cache", "analysis");
} else if (!path.isAbsolute(cacheDir)) {
  process.env.AI_CACHE_DIR = path.resolve(root, cacheDir);
}

const publicDir = path.join(root, "public");
if (fs.existsSync(publicDir)) {
  fs.cpSync(publicDir, path.join(standalone, "public"), { recursive: true });
}
fs.cpSync(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"), { recursive: true });

await import(pathToFileURL(server).href);
