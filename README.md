# UtaKaisetsu 歌解説

Ứng dụng web giúp học tiếng Nhật qua lời bài hát: tìm lời bài hát tiếng Nhật trên web, bấm chọn một hoặc nhiều câu, và nhận phân tích chuyên sâu (furigana, romaji, dịch sát nghĩa + tự nhiên, ngữ pháp, từ vựng, cấp JLPT, ghi chú đặc trưng của lời nhạc) bằng AI.

- Ngôn ngữ giải thích mặc định là **tiếng Việt**, chuyển sang **English** bằng một nút bấm.
- Giao diện tối ưu cho việc đọc (dark mode mặc định, có light mode), chữ Kanji/Kana dễ đọc.
- Có phương án **dán lời thủ công** cho những bài không tìm thấy trên nguồn lời.

---

## 1. Yêu cầu

- **Node.js ≥ 20.9** (khuyến nghị 20 LTS hoặc 22 LTS) và npm.
- Một API key của Gemini, OpenAI hoặc Anthropic — *hoặc* một endpoint tương thích OpenAI.
  - Gemini có gói miễn phí, nên đây là lựa chọn mặc định.

Không cần cơ sở dữ liệu, không cần đăng ký tài khoản ở bất kỳ đâu.

## 2. Cài đặt và chạy

```bash
npm install

# Cách 1 — nhanh nhất: chạy dev server, key nhập sau trên giao diện
npm run dev            # mở http://localhost:3000

# Cách 2 — cấu hình sẵn key trên máy chủ
cp .env.example .env.local
# mở .env.local và điền GEMINI_API_KEY=...
npm run dev
```

Bản production:

```bash
npm run build
npm start              # chạy bản build standalone, mặc định http://0.0.0.0:3000
```

Đổi cổng hoặc địa chỉ: `PORT=8080 HOSTNAME=127.0.0.1 npm start`.

> `npm start` dùng bản build **standalone** của Next.js (nhẹ, chỉ gồm các file cần thiết) nên `next start` trực tiếp sẽ in cảnh báo. Nếu triển khai bằng Docker, chỉ cần chép thư mục `.next/standalone` (cộng `.next/static` và `public/` nếu có) là đủ.

### 2.1. Đưa web lên mạng

Mã nguồn nằm trên GitHub; để chạy web online cần một máy chủ Node — GitHub Pages chỉ phục vụ trang tĩnh nên không chạy được ứng dụng này (các API `/api/lyrics`, `/api/analyze` cần chạy phía máy chủ).

- **Vercel** (hợp với Next.js nhất): đăng nhập bằng GitHub → **Add New → Project** → chọn repo → **Deploy**. Vercel tự nhận Next.js và chạy `npm run build`; `next.config.ts` tự tắt bản standalone khi build trên Vercel.
- **Render, VPS hoặc Docker**: dùng bản standalone — `npm run build` rồi `npm start` (cổng mặc định 3000, đổi bằng `PORT`).

Nếu để công khai, **không** đặt `GEMINI_API_KEY` trên máy chủ: mỗi người dùng tự nhập key trong **Cài đặt AI**. Nếu đặt key trên máy chủ thì bất kỳ ai có URL đều dùng được key đó.

## 3. Cấu hình AI

### 3.1. Nhập key trên giao diện (khuyến nghị khi dùng cá nhân)

Bấm biểu tượng **bánh răng** (góc trên bên phải) → chọn nhà cung cấp → dán API key → **Lưu**. Có nút **Kiểm tra kết nối** để thử key ngay.

Key được lưu **chỉ trong trình duyệt của bạn** (`localStorage`) và gửi kèm mỗi yêu cầu phân tích qua header; máy chủ không lưu lại.

### 3.2. Cấu hình bằng biến môi trường (khi triển khai cho nhiều người)

| Biến | Ý nghĩa |
| --- | --- |
| `GEMINI_API_KEY` (hoặc `GOOGLE_API_KEY`) | Key Google Gemini |
| `OPENAI_API_KEY` | Key OpenAI |
| `ANTHROPIC_API_KEY` | Key Anthropic Claude |
| `AI_API_KEY` + `AI_BASE_URL` + `AI_MODEL` | Endpoint tương thích OpenAI (OpenRouter, Ollama, vLLM…) — chỉ cấu hình trên máy chủ |
| `AI_PROVIDER` | Ép dùng một nhà cung cấp: `gemini` \| `openai` \| `anthropic` \| `openai-compatible` |
| `AI_MODEL` | Đổi model (mặc định: `gemini-4-hydrogen`, `gpt-6.2-sol`, `claude-sonnet-5-5`) |
| `AI_THINKING_LEVEL` | Mức suy nghĩ của Gemini: `low` (mặc định), `medium`, `high`, `xhigh` — tăng lên thì kỹ hơn nhưng chậm và tốn token hơn |
| `AI_FALLBACK_MODELS` | Model dự phòng (phân tách bằng dấu phẩy) khi model chính quá tải/hết lượt. Mặc định với Gemini: `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`; đặt chuỗi rỗng để tắt |
| `AI_CACHE_DIR` | Thư mục lưu bộ nhớ đệm phân tích (mặc định `.cache/analysis`) |
| `LRCLIB_BASE_URL`, `VOCADB_BASE_URL` | Đổi địa chỉ nguồn lời bài hát |
| `LYRICS_USER_AGENT` (hoặc `LRCLIB_USER_AGENT`) | User-Agent gửi tới các nguồn lời bài hát |
| `LYRICS_QUERY_DELAY_MS` | Khoảng nghỉ giữa các truy vấn dự phòng gửi LRCLIB (mặc định `700`) |

Nếu có nhiều key trong môi trường mà không chỉ định `AI_PROVIDER`, ứng dụng chọn theo thứ tự: Gemini → OpenAI → Anthropic → OpenAI-compatible.

> **Không commit key thật.** `.env.local` và mọi file `.env*` (trừ `.env.example`) đã nằm trong `.gitignore`. Nếu lỡ commit một key, hãy tạo key mới ngay — xóa file khỏi lịch sử Git là chưa đủ.

### 3.3. Lấy API key ở đâu?

**Google Gemini (khuyên dùng, có gói miễn phí)**

1. Mở <https://aistudio.google.com/apikey> và đăng nhập bằng tài khoản Google.
2. Chấp nhận điều khoản sử dụng. Người dùng mới sẽ được tạo sẵn một project và một API key: bấm vào key đó rồi **Copy**.
3. Nếu bạn đã có tài khoản Google Cloud: vào **Dashboard → Projects → Import projects**, sau đó quay lại trang **API Keys**. Project được import có thể phải xác minh trước khi dùng được gói miễn phí.
4. Nếu chưa có key: bấm **Create API key**, chọn project (nếu được hỏi) rồi sao chép key.
5. Key tạo từ 28/5/2026 là *auth key* và dùng được ngay. Key cũ có nhãn **Unrestricted** sẽ bị từ chối: bấm vào nhãn → **Add restrictions** → **Restrict to Gemini API only**, hoặc tạo key mới.
6. Không cần thẻ tín dụng cho gói miễn phí. Xem giới hạn tại <https://aistudio.google.com/rate-limit> và lượng dùng tại <https://aistudio.google.com/usage>.

**OpenAI**

1. Đăng nhập <https://platform.openai.com> (khác với chatgpt.com).
2. Mở <https://platform.openai.com/api-keys> → **Create new secret key** → đặt tên, chọn project và thời hạn.
3. Sao chép key ngay (chỉ hiện một lần).
4. Nạp credit trước khi dùng: **Settings → Billing** (tối thiểu $5).

**Anthropic Claude**

1. Đăng nhập <https://platform.claude.com>.
2. Mở <https://platform.claude.com/settings/keys> → **Create key** → đặt tên, chọn thời hạn và workspace cụ thể (ví dụ *Default workspace*).
3. Sao chép key (chỉ hiện một lần).
4. Nạp credit ở trang **Billing** (tạo được key mà chưa có credit thì gọi API vẫn lỗi).

> Với Anthropic, hãy chọn key gắn với **một workspace cụ thể**. Key phạm vi cả tổ chức (*Organization*) yêu cầu header `anthropic-workspace-id` trong mọi request, mà ứng dụng này không gửi.

**Endpoint tương thích OpenAI** (chỉ cấu hình bằng biến môi trường): ví dụ OpenRouter — tạo key tại <https://openrouter.ai/settings/keys>, rồi đặt `AI_BASE_URL=https://openrouter.ai/api/v1`, `AI_MODEL=<tên model>` và `AI_API_KEY=<key>`.

### 3.4. Nguồn lời bài hát

Ứng dụng tìm song song trên hai nguồn, cả hai đều miễn phí và không cần key:

| Nguồn | Phù hợp với | Ghi chú |
| --- | --- | --- |
| [LRCLIB](https://lrclib.net) | Nhạc phổ thông (J-pop, anime, idol…) | Có cả lời thường và lời đồng bộ (LRC). Tối đa 20 kết quả mỗi truy vấn, không phân trang |
| [VocaDB](https://vocadb.net) | Nhạc Vocaloid, UTAU, ca sĩ ảo | API công khai; chỉ lấy lời gốc tiếng Nhật. [Điều khoản API](https://wiki.vocadb.net/docs/public-api) |

Cách hoạt động:

- Ứng dụng lọc bỏ các bản ghi không có lời, làm sạch tên bài và loại trùng (ưu tiên bản của LRCLIB).
- LRCLIB chỉ tìm theo chuỗi liền, nên khi chưa có kết quả khớp đủ mọi từ khóa, ứng dụng thử thêm các truy vấn "khoan dung" hơn (chỉ tên bài, từng từ) rồi xếp hạng lại theo mức khớp.
- VocaDB chỉ khớp được tên bài, nên ứng dụng tự đoán phần tên bài trong truy vấn (thử nguyên truy vấn trước khi tên bài có nhiều từ, ví dụ `SHIAWASE FOR YOU!`).
- Một bài trên VocaDB có thể có nhiều tên (kana, romaji, tiếng Anh); ứng dụng hiển thị tên khớp với từ khóa bạn gõ.
- Một nguồn lỗi không làm hỏng cả lần tìm kiếm; chỉ báo lỗi khi cả hai nguồn đều không trả lời được.
- Mỗi kết quả hiển thị nhãn nguồn; trang lời bài hát có liên kết về trang gốc trên VocaDB.

Nếu một bài không có trong hai nguồn trên, hãy dùng **Dán thủ công**.

## 4. Cách dùng

1. **Tìm bài hát** — nhập tên bài, ca sĩ hoặc từ khóa (kanji, kana, romaji hoặc tiếng Anh), rồi bấm **Tìm**. Chọn một kết quả để tải lời.
2. **Dán thủ công** — nếu không tìm thấy bài (hoặc nguồn không có lời), chuyển sang tab **Dán thủ công**, dán lời vào ô văn bản (mỗi dòng một câu; có thể dán cả định dạng LRC có timestamp) rồi bấm **Dùng lời này**.
3. **Chọn câu** — bấm vào một dòng để chọn; **Shift + bấm** để chọn nhiều dòng liền kề; **Chọn tất cả** / **Bỏ chọn** ở thanh công cụ. Các câu đã chọn hiện ngay trong khung **Phân tích** bên phải. Câu nào đã có phân tích được tô nền xanh trong khung lời bài hát. Trong khung **Phân tích**, khi bạn chọn thêm một câu chưa dịch, các thẻ đã phân tích tự thu gọn thành một dòng (số thứ tự + câu tiếng Nhật + nghĩa) để câu mới nổi bật khi dịch tiếp; bấm vào dòng đó để mở lại, hoặc bấm **Thu gọn** trên thẻ để thu lại.
4. **Phân tích** — bấm **Phân tích N câu** (hoặc biểu tượng ✨ ở cuối một dòng để phân tích riêng câu đó). Mỗi câu hiển thị:
   - Câu gốc kèm **furigana**; bật thêm **romaji** để hiện cả kana và romaji.
   - **Dịch sát nghĩa** và **dịch tự nhiên** (trong ngữ cảnh bài hát), kèm ghi chú ngữ cảnh.
   - **Ngữ pháp**: mẫu câu, phần xuất hiện trong câu (được tô sáng), chức năng, sắc thái, ví dụ, **cấp JLPT** và nhãn sắc thái (trang trọng, thân mật, văn chương, thơ, khẩu ngữ…).
   - **Từ vựng**: dạng từ điển, từ loại, nghĩa theo ngữ cảnh, ghi chú cách dùng, cấp JLPT, liên kết tra cứu trên Jisho.
   - **Ghi chú lời nhạc**: rút gọn, đảo ngữ, lược chủ ngữ, ẩn dụ, chơi chữ…
5. **Đổi ngôn ngữ** — nút **VI / EN** trên thanh đầu trang đổi toàn bộ phần giải thích, nghĩa từ và bản dịch. Những câu đã có phân tích ở ngôn ngữ mới hiện ra ngay, không gọi lại AI.
6. **Sao chép** — mỗi thẻ có nút **Sao chép** (Markdown), và **Sao chép tất cả** để lấy toàn bộ các câu đã phân tích.
7. **Giao diện** — nút mặt trăng/mặt trời để đổi dark/light; trên màn hình nhỏ có hai tab **Lời bài hát** / **Phân tích**.
8. **Tải lại trang** — khi mở một bài, thanh địa chỉ ghi `?song=<nguồn>:<id>` nên bấm **F5** vẫn mở lại đúng bài. Các câu đang chọn, kết quả phân tích và trạng thái thu gọn được giữ trong `sessionStorage` của tab, nên chỉ mất khi **đóng tab** (hoặc khi bạn bấm quay lại để đóng bài). Mở liên kết ở tab mới sẽ tải lại bài hát từ nguồn, không mang theo kết quả phân tích của tab cũ.

## 5. Độ chính xác và chống "bịa" kiến thức

- Mô hình AI bắt buộc trả về **JSON theo schema cố định** (structured output của từng nhà cung cấp), sau đó được kiểm tra lại bằng Zod.
- **Kiểm tra bám sát câu gốc**: mọi mẫu ngữ pháp và từ vựng mà AI đưa ra đều phải xuất hiện thật trong câu đang phân tích; mục nào không khớp sẽ bị loại bỏ. Furigana cũng được căn lại theo đúng vị trí trong câu.
- Những mẫu **ngoài chuẩn JLPT** được gắn nhãn riêng (*Ngoài JLPT*) kèm lời giải thích, thay vì bị ép vào N5–N1.
- Kết quả được **lưu đệm** theo câu + ngôn ngữ + model, nên chọn lại câu cũ không tốn token và không đổi nội dung. Bản đệm của model dự phòng cũng được dùng lại, nên khi model chính đang quá tải thì câu đã phân tích vẫn trả về ngay.

> Lưu ý: AI vẫn có thể sai. Với từ vựng, hãy bấm liên kết **Jisho** trên từng từ để đối chiếu; với ngữ pháp, hãy đối chiếu giáo trình khi cần chắc chắn tuyệt đối.

## 6. Kiểm thử và chất lượng mã

```bash
npm test           # kiểm thử đơn vị (parse lời, làm sạch tên bài, gộp & xếp hạng nguồn lời, chọn dòng, chuẩn hóa AI, adapter nhà cung cấp, hook phiên học, thanh địa chỉ & lưu phiên)
npm run typecheck  # TypeScript
npm run lint       # ESLint
npm run build      # bản build production
```

Khi đẩy lên GitHub, workflow trong `.github/workflows/ci.yml` tự chạy đủ bốn lệnh trên cho mỗi lần push và pull request; không cần cấu hình secret nào.

## 7. Cấu trúc mã nguồn

```
src/
  app/
    api/
      lyrics/search      GET  tìm lời bài hát (LRCLIB + VocaDB)
      lyrics/[id]        GET  lấy lời của một bài
      analyze            POST phân tích các câu được chọn
      ai/status          GET  trạng thái cấu hình AI (không bao giờ trả về key)
      ai/test            POST kiểm tra kết nối tới nhà cung cấp
    layout.tsx, page.tsx, globals.css
  components/            giao diện (App, SearchPanel, LyricsPanel, AnalysisPanel, AnalysisCard, Header, SettingsDialog…)
  lib/
    ai/                  prompt, schema, adapter từng nhà cung cấp, chuẩn hóa & chống bịa, bộ nhớ đệm
    lyrics/              gộp nhiều nguồn (LRCLIB, VocaDB), xếp hạng & loại trùng, làm sạch tên bài, tách lời (bỏ timestamp LRC, nhãn đoạn, dòng ghi công)
    client/              gọi API từ trình duyệt, cài đặt, logic chọn dòng và thu gọn thẻ, hook phiên học (use-lyrics-session), thanh địa chỉ (song-url), lưu phiên (session-store)
    server/              tiện ích HTTP, giới hạn tần suất
    i18n.ts              từ điển giao diện Việt / Anh
tests/                   kiểm thử đơn vị (Node test runner + tsx; hook và component React chạy trên jsdom)
scripts/start-standalone.mjs   chạy bản build standalone
```

## 8. Giới hạn đã biết

- Lời bài hát do cộng đồng đóng góp (LRCLIB, VocaDB) nên có thể thiếu một số bài, thiếu dòng, hoặc sai vài ký tự — khi đó hãy dùng **Dán thủ công**.
- Hai nguồn miễn phí này không có nhiều bài mới hoặc bài hiếm (ví dụ một số bài Vocaloid, bài phát hành gần đây). LRCLIB chỉ trả về tối đa 20 kết quả mỗi truy vấn và không phân trang, nên bài có tên quá phổ biến có thể không lên tới đầu.
- Ứng dụng chỉ phân tích **lời tiếng Nhật**; lời tiếng Anh đi kèm trong bản ghi sẽ được hiển thị nhưng không phải mục tiêu phân tích.
- Giới hạn tần suất mặc định (theo IP, trong bộ nhớ): tìm kiếm 60 lần/phút, phân tích 30 lần/phút. Khi chạy nhiều instance, cần chuyển sang bộ đếm dùng chung (Redis) nếu muốn giới hạn chính xác.
- Chưa có xác thực người dùng: bất kỳ ai truy cập được URL đều dùng được key cấu hình trên máy chủ. Khi triển khai công khai, hãy đặt sau lớp xác thực hoặc dùng key nhập trên trình duyệt.
