# BÁO CÁO RÀ SOÁT LỖI TOÀN DIỆN — TÒA SOẠN HUỆ TÍM (P9)

**Phạm vi & Nguyên tắc.** Kết luận trong báo cáo này chỉ dựa trên các lệnh kiểm tra, kiểm thử tự động, phân tích tĩnh và chạy thử thực tế đã thực thi trong môi trường container. Không tìm thấy lỗi P0 hay P1 nào còn tồn đọng **trong phạm vi đã kiểm** sau vòng sửa P9; những phần phụ thuộc đăng nhập Google thật, Gemini API trực tuyến hoặc thiết bị di động thật được ghi rõ **`CHƯA KIỂM THỬ`** và liệt kê tại mục **`NGƯỜI DÙNG CẦN KIỂM`**.

---

## 1. Bảng tổng hợp lỗi & xử lý theo mức độ (P0–P3)

| Mã | Mức | Vị trí | Mô tả vấn đề | Trạng thái / Cách xử lý |
|---|---|---|---|---|
| P1-01 | **P1** | `server.ts:23-27` | Thiếu header bảo mật `Referrer-Policy` trên phản hồi HTTP của Express. | **ĐÃ SỬA** — Thêm `Referrer-Policy: strict-origin-when-cross-origin` cạnh `X-Content-Type-Options: nosniff`; kiểm chứng qua HTTP test & `curl -i`. |
| P1-02 | **P1** | `client/components/AudioPlayerCard.tsx:756, 857, 1093, 1157, 1200, 1203` | Độ tương phản màu chữ/biểu tượng `< 4.5:1` (`#DD7500` trên nền `#FFF8EB`/trắng/`#FAF8FC` đạt `3.00–3.17:1`; `#7A7A7A` trên `#FAF8FC` đạt `4.07:1`). | **ĐÃ SỬA** — Chuyển sang `#8A5200` (`6.05–6.39:1`) và `#5A5A5A` (`6.53:1`), đạt chuẩn WCAG 2.1 AA. |
| P1-03 | **P1** | `client/components/AudioPlayerCard.tsx:400`, `VoicePicker.tsx:84`, `GlossaryPage.tsx:411` | Bấm đúp nhanh nút "Tạo giọng đọc" hoặc bấm liên tiếp "Nghe thử" giữa 2 giọng/từ có thể gửi 2 request TTS đồng thời, chạm khóa `429 TTS_BUSY`. | **ĐÃ SỬA** — Chặn gọi trùng khi đang có tác vụ chạy (`abortRef.current`/`jobRunning`, `testingVoiceId`, `pronTestingKey`) và vô hiệu hóa nút nghe thử khác khi đang tải. |
| P9G-01 | **P3 (Dọn dẹp)** | `/src`, `package.json:27` | Tồn tại thư mục `/src` rỗng từ template và dependency `motion` (`^12.23.24`) không được import ở bất kỳ đâu. | **ĐÃ DỌN** — Xóa `/src` rỗng và gỡ `"motion"` khỏi `package.json`; đã kiểm lại `npm run build` và TypeScript đạt 0 lỗi. |
| P2-01 | **P2** | `client/services/store.ts:108-109` | Khi gặp lỗi Firestore khác quota, `handleFirestoreError` ném `JSON.stringify(errInfo)` (chứa `authInfo` thô) khiến toast có thể hiện chuỗi JSON kỹ thuật thay vì câu tiếng Việt gọn. | **CHỜ NGƯỜI DÙNG QUYẾT ĐỊNH** (giữ nguyên để bảo toàn log chẩn đoán Firestore). |
| P2-02 | **P2** | `tsconfig.json` | Chưa bật `"strict": true` trong file cấu hình (dù chạy `npx tsc --noEmit --strict` hiện đạt 0 lỗi). | **CHỜ NGƯỜI DÙNG QUYẾT ĐỊNH** (không sửa diện rộng ngoài yêu cầu P9). |
| P2-03 | **P2** | `bun.lock` (`@grpc/grpc-js`) | `bun audit` báo 2 lỗ hổng bắc cầu trong `@grpc/grpc-js@1.9.16, 1.14.7` (thuộc `firebase`/`firebase-admin`: 1 high, 1 low). Không có đường khai thác trực tiếp từ app. | **CHỜ NGƯỜI DÙNG QUYẾT ĐỊNH** (phụ thuộc bản nâng cấp upstream của Firebase SDK). |
| P3-01 | **P3** | `package.json`, `vite.config.ts` | `autoprefixer` trong `devDependencies` không dùng trực tiếp với `@tailwindcss/vite` v4; plugin `copy-unbundled-src-assets` bỏ qua êm khi không có `src/assets`. | **CHỜ NGƯỜI DÙNG QUYẾT ĐỊNH**. |

---

## 2. Kết quả kiểm tĩnh, hợp đồng P1 & bảo mật ứng dụng

| Hạng mục kiểm | Lệnh / Phạm vi | Kết quả thực |
|---|---|---|
| TypeScript nghiêm ngặt | `npx tsc --noEmit --strict` | **ĐẠT** (0 lỗi). |
| ESLint Security Rules | `npm run lint:rules` (`eslint firestore.rules`) | **ĐẠT** (0 lỗi, 0 cảnh báo). |
| Build sản phẩm | `npm run build` (`vite build`) | **ĐẠT** (`dist/` tạo sạch). |
| Quét chuỗi cấm trên source & `dist/` | `GCS_BUCKET_NAME`, `DAILY_QUOTA_LIMIT`, `Radio`, `agent/`, `@google-cloud/storage`, `lamejs` gốc, `AIza` | **ĐẠT**: Không có `GEMINI_API_KEY` trong `dist/`; chuỗi `AIza...` duy nhất trong `dist/` là `apiKey` công khai của Firebase Web SDK (`firebase-applet-config.json`); `firebase/storage` chỉ là chuỗi nội bộ trong danh mục package của `@firebase/app`, không có lệnh import. |
| Hợp đồng P1 & Resilience | `npx --yes tsx --test tests/*.ts client/**/*.test.ts server/**/*.test.ts` | **ĐẠT 95/95 test** (0 lỗi): `TEXT_CHAIN`, `TTS_CHAIN`, `ALLOW_SYSTEM_KEY_FALLBACK`, 401/403 key invalid, 429 1 giờ, 503 thử lại 2 lần (~1,2s / ~2,5s) + 2 phút, 400 không fallback, đứt stream giữ chữ, tách luồng Text/TTS, `matchGlossary` ≤ 30, 74 ý tưởng tĩnh không trùng, chuẩn tiếng Việt NFC/đ-Đ/collator/`dd/MM/yyyy`/24h. |
| Audit phụ thuộc | `bun audit` | 2 cảnh báo bắc cầu trong `@grpc/grpc-js` dưới `firebase`/`firebase-admin` (không ảnh hưởng runtime API). |

---

## 3. Ma trận kiểm tra Route API (`15` endpoint / `8` router)

Tất cả endpoint dưới đây đều đã được kiểm chứng thực tế bằng HTTP test (`tests/p9-security-routes.test.ts`), và `GET /api/health`, `GET /api/meta/genres` đã kiểm chứng thêm bằng `curl -i` trên server thật `http://localhost:3000`:

| Route | Không có Token | Token sai / hết hạn | Đã xác thực (middleware `requireAuth`) | Bảo vệ bổ sung |
|---|---|---|---|---|
| `GET /api/health` | `401` | `401` | Kiểm `GEMINI_API_KEY` (ẩn key nếu lỗi) | `Referrer-Policy`, `nosniff`, không `X-Powered-By` |
| `GET /api/meta/genres` | `401` | `401` | Trả 18 thể loại Hướng đạo | Chỉ đọc dữ liệu tĩnh server |
| `GET /api/meta/styles` | `401` | `401` | Trả 8 phong cách viết | Chỉ đọc dữ liệu tĩnh server |
| `GET /api/meta/glossary-seed` | `401` | `401` | Trả bộ thuật ngữ gốc | Chỉ đọc JSON tĩnh server |
| `GET /api/meta/ideas` | `401` | `401` | Trả 10 nhóm + 74 đề tài | Chỉ đọc dữ liệu tĩnh server |
| `GET /api/feed` | `401` | `401` | Lấy RSS từ nguồn cố định (`hdvn` / `scout`) | Chặn `http://`, IP nội bộ/loopback/metadata (`169.254.169.254`), kiểm tra host allowlist, tối đa 2 MB & 3 redirect |
| `POST /api/key/check` | `401` | `401` | Kiểm tra key cá nhân slot `0..4` qua `countTokens` | Che `AIza...` trước khi trả thông báo |
| `POST /api/ideas/suggest` | `401` | `401` | Gợi ý 5 ý tưởng JSON | Khóa 1 lượt đồng thời/user, lọc trùng Jaccard ≥ 0,7 |
| `POST /api/text/stream` | `401` | `401` | Stream NDJSON theo `task` | Tối đa 2 job chạy song song/user, lưu tạm trên RAM, không rớt khi client đóng sớm |
| `GET /api/jobs/:id` | `401` | `401` | Đọc trạng thái job trong RAM | Ràng buộc theo `job.uid === req.user.uid` |
| `POST /api/jobs/:id/cancel` | `401` | `401` | Hủy job đang chạy | Ràng buộc theo `job.uid === req.user.uid` |
| `GET /api/tts/voices` | `401` | `401` | Trả danh mục 10 giọng vùng miền | Chỉ đọc cấu hình TTS |
| `POST /api/tts/plan` | `401` | `401` | Tính `audioId`, `textHash`, số đoạn | Chuẩn hóa NFC, không làm thay đổi văn bản gốc |
| `POST /api/tts/voice-sample` | `401` | `401` | Tạo MP3 câu mẫu ≤ 300 ký tự | Chặn song song (`429 TTS_BUSY`), cache RAM theo `uid` |
| `POST /api/tts/segment` | `401` | `401` | Tạo 1 đoạn MP3 48 kbps (`≤ 900` / `≤ 3500` ký tự) | Khóa `1` lượt TTS/user, không tự hủy khi client rớt mạng |

> *Ghi chú `403 Forbidden`:* `requireAuth` từ chối email chưa xác minh (`email_verified !== true`), khi `ALLOWED_EMAILS` rỗng (fail-closed) và khi email không nằm trong `ALLOWED_EMAILS` (`parseAllowlist` đã kiểm unit test; phân nhánh Firebase JWT thật chưa có token Google thật trong container để kiểm end-to-end -> ghi mục `CHƯA KIỂM THỬ`).

---

## 4. Ma trận quy tắc `firestore.rules`

| Đường dẫn tài liệu | `get` | `list` | `create` / `update` | `delete` | Điều kiện kiểm soát chính |
|---|---|---|---|---|---|
| `/{document=**}` | ❌ | ❌ | ❌ | ❌ | Chặn mặc định toàn bộ đường dẫn lạ |
| `/system/{docId}` | ❌ | ❌ | ❌ | ❌ | Khóa hoàn toàn phía client |
| `/test/connection` | ✅ (`isSignedIn`) | ❌ | ❌ | ❌ | Chỉ kiểm kết nối client SDK |
| `/users/{uid}/contents/{contentId}` | `isOwner` | `isOwnerForList` | `isOwner` + `isValidContent` | `isOwner` | Đúng `uid`, email đã xác minh & trong allowlist, giới hạn độ dài & trường cho phép, kiểm `request.time` |
| `/users/{uid}/jobs/{jobId}` | `isOwner` | `isOwnerForList` | ❌ | ❌ | Client không được ghi `jobs` |
| `/users/{uid}/audio/{audioId}` | `isOwner` | `isOwnerForList` | `isOwner` + `isValidAudioMeta` | `isOwner` | Phương án A Starter Tier: client SDK đúng chủ sở hữu; ép `format == 'mp3'`, `24000 Hz`, `48 kbps`, `totalBytes <= 600 MB`, `segments <= 200` |
| `/users/{uid}/audio/{audioId}/parts/{partId}` | `isOwner` | `isOwnerForList` | `isOwner` + `isValidAudioPart` | `isOwner` | Ép `data is bytes`, `0 < size <= 700.000` byte, `0 <= seq < 1000` |
| `/users/{uid}/glossary/{termId}` | `isOwner` | `isOwnerForList` | `isOwner` + `isValidGlossaryTerm` | `isOwner` | Kiểm trường & độ dài `term`/`definition`/`usage`/`source` |
| `/users/{uid}/ideas/{ideaId}` | `isOwner` | `isOwnerForList` | `isOwner` + `isValidIdea` | `isOwner` | `source in ['ai', 'user']`, khóa bất biến `createdAt` |
| `/users/{uid}/settings/profile` | `isOwner` | ❌ | `isOwner` + `isValidProfile` | ❌ | Cấm list/xóa |
| `/users/{uid}/settings/voices` | `isOwner` | ❌ | `isOwner` + `isValidVoices` | ❌ | Cấm list/xóa |
| `/users/{uid}/settings/pronunciation` | `isOwner` | ❌ | `isOwner` + `isValidPronunciation` | ❌ | Giới hạn tối đa `200` mục |
| `/users/{uid}/settings/usage` | `isOwner` | ❌ | `isOwner` + `isValidUsage` | ❌ | Ép `0 <= audioBytes <= 629.145.600` (600 MB) |

> *Lưu ý Starter Tier:* Trong `firestore.rules`, hàm `allowed()` kiểm `exists(/databases/.../system/allowlist)`. Trên Starter Tier chưa có tài liệu `system/allowlist`, hàm `exists()` dùng danh sách dự phòng đúng với 2 email quản trị và có thể tính 1 lượt đọc đánh giá rules cho mỗi yêu cầu mạng lên server nếu chưa được cache phiên rules.

---

## 5. Ngân sách Firestore theo luồng thao tác (hạn mức ngày: 40k ghi / 50k đọc / 50k realtime)

| Luồng sử dụng | Lượt ghi / lượt chạy | Lượt đọc / lượt chạy | Realtime listener | Đánh giá ngân sách |
|---|---|---|---|---|
| **Mở ứng dụng & điều hướng chính** | 0 | 1 (`profile`) + tối đa 30 (`contents` khi vào Thư viện, đọc cache cục bộ trước) | 0 | **ĐẠT** (`persistentLocalCache` giảm tải đọc lặp lại). |
| **Viết 1 bài hoàn chỉnh (Ý tưởng → Dàn ý → Bản nháp → Hoàn thiện)** | ~10–35 lượt (`AUTOSAVE_DEBOUNCE_MS = 2500`, chỉ ghi khi `isDirty`) | 1–3 lượt | 0 | **ĐẠT** (rất xa ngưỡng tối đa ~300 lượt ghi/bài). |
| **Trang Thuật ngữ & Cách đọc** | 1 lượt mỗi lần thêm/sửa/xóa | Đọc ban đầu tập thuật ngữ người dùng + `pronunciation` | **1** `onSnapshot` trên `users/{uid}/glossary` (tự `unsub()` khi thoát trang) | **ĐẠT** (không có `onSnapshot` trên collection lớn `contents`/`ideas`/`audio`). |
| **Tạo Podcast 1 bài dài ~5–10 phút (3–5 đoạn)** | 2 lượt kiểm/trước + 2 lượt/đoạn (`parts` + transaction `meta/usage`) + 1 lượt liên kết `contents` ≈ **8–13 lượt ghi** | ~6–10 lượt đọc (hoặc **0** nếu trúng cache IndexedDB) | 0 | **ĐẠT**; bấm nghe lại từ máy hoặc tải lại từ Firestore tiêu **0 lượt TTS** và **0 lượt ghi**. |
| **Dọn kho audio (xóa 1 bản 4 đoạn)** | 1 batch xóa parts + 1 transaction xóa meta & trừ `usage` = **2 lượt ghi** | 1 `list` parts + 2 `tx.get` | 0 | **ĐẠT**. |

---

## 6. Số đo thực tế đường ống Âm thanh & Xác thực trình duyệt

- **Mã hóa 3 phút WAV 24 kHz mono → MP3 CBR 48 kbps (`@breezystack/lamejs`)**:
  - Thời gian xử lý: `4.843,1 ms` (`~4,84 s` cho 180 giây âm thanh).
  - Kích thước đầu ra: `1.080.288 byte` (**`351,7 KB/phút`** ≈ `0,34 MB/phút`).
  - Thông số khung MP3: `MPEG-2 Layer III`, `24.000 Hz`, `1 kênh (mono)`, `48 kbps`, `dur = 180.048 ms`.
- **Kiểm thử E2E Audio (`tests/p9-audio-e2e.test.ts`, kịch bản > 8.000 ký tự, 3 đoạn)**:
  - Đoạn 0–1 lưu thành công trước khi đoạn 2 giả lập lỗi → tạo bản `partial`, `usage.audioBytes` khớp tổng byte đã lưu.
  - Chạy tiếp (`resume`) chỉ tổng hợp đoạn 2 (đoạn 0–1 lấy lại từ `AudioStore`, không gọi TTS lại).
  - Xóa IndexedDB và tải lại từ `AudioStore`: `0` lượt TTS, đầu ra byte khớp 100%, văn bản gốc không bị thay đổi.
  - `ffprobe` & `ffmpeg -v error -i ... -f null -`: **0 lỗi giải mã**, đúng `mp3 / 24000 Hz / mono / 48000 bps`, thời lượng khớp tổng `durationMs`.
- **Trình duyệt headless Chromium (`playwright-cli`) trên `http://localhost:3000`**:
  - Màn hình đăng nhập hiển thị đúng tiếng Việt (`lang="vi"`), font `Newsreader` + `Be Vietnam Pro` nạp đủ (`28` font faces), `0` console error/warning.
  - Bốn kích thước `1280×800`, `768×1024`, `390×844`, `360×800`: `scrollWidth === innerWidth` (không tràn ngang).

---

## 7. Hạng mục `CHƯA KIỂM THỬ`

1. **Đăng nhập Google Auth thật & `403` do sai email/chưa xác minh email trên máy chủ thật**: môi trường container không có tài khoản Google tương tác để cấp JWT thật.
2. **Gọi Gemini API Văn bản & TTS thật qua mạng Google Cloud** (`gemini-4-hydrogen`, `gemini-3.8-flash-tts`, ...): phụ thuộc `GEMINI_API_KEY` và hạn mức project thật (các bài kiểm tra dùng giả lập phản hồi SDK theo đúng hợp đồng).
3. **Firebase Firestore Emulator & đọc/ghi Firestore thật sau đăng nhập**: chưa chạy `firebase emulators:start` trong container; quy tắc bảo mật được kiểm bằng `@firebase/eslint-plugin-security-rules` và rà soát tĩnh.
4. **Phát âm thanh Web Audio API, `playbackRate` giữ cao độ, phối nhạc hiệu/nhạc nền trực tiếp & xuất file trên thiết bị thật** (iOS Safari, Android Chrome, WebView Zalo/Facebook).
5. **Nguồn RSS thực tế `hdvn.info` và `scout.org` qua mạng Internet bên ngoài**.

---

## 8. Danh sách `NGƯỜI DÙNG CẦN KIỂM` (xếp theo thứ tự ưu tiên)

1. **[Ưu tiên 1 — Bắt buộc] Đăng nhập & Phân quyền**: Mở app bằng email được phép (`jostaan@gmail.com` / `hdsnonnuoc@gmail.com`) và thử 1 email khác ngoài danh sách để xác nhận chặn `403`; mở tab **Cá nhân hóa** → bấm kiểm tra trạng thái hệ thống & nhập thử API key cá nhân (nhớ dùng key từ project Google Cloud khác nhau nếu muốn chia hạn mức).
2. **[Ưu tiên 2] Quy trình Viết báo & Lưu bền (P2–P4)**: Dùng tab **Ý tưởng** gợi ý/chọn đề tài → chuyển sang **Viết** tạo Dàn ý → Bản nháp → chỉnh sửa → tải lại trang (F5) kiểm tra tự lưu nháp & đồng bộ Firestore không mất chữ.
3. **[Ưu tiên 3] Podcast & Giọng đọc vùng miền (P6–P7)**: Trên 1 bài viết ~3.000 chữ, vào **Phòng thu Podcast**, bấm **Nghe thử** vài giọng Sài Gòn/Huế/Hà Nội (lưu ý nghe chất lượng giọng thật để cập nhật đánh giá), thử **Từ điển cách đọc** (bấm nghe thử và xác nhận bài viết gốc giữ nguyên), tạo Podcast nhiều đoạn, thử ngắt giữa chừng rồi bấm tiếp tục để kiểm tính năng nối đoạn không tốn lại lượt TTS.
4. **[Ưu tiên 4] Phối nhạc hiệu, nhạc nền & Xuất file MP3 (Bổ sung P7)**: Chọn thử 1 nhạc hiệu mở đầu + 1 nhạc nền, nghe thử chuyển tiếp (nhạc hiệu chạy trước → vào giọng đọc + nhạc nền có fade-in/out), bấm **Tải audio gốc** và **Tải Podcast có nhạc**, mở file tải về trên điện thoại/máy tính.
5. **[Ưu tiên 5] Di động thực tế, iOS Safari & Zalo WebView (P8)**: Mở link trên **iPhone Safari** và **Android Chrome** kiểm tra nghe khóa màn hình (Media Session), mini-player khi chuyển tab, chia sẻ copy/tải văn bản, và mở thử qua **Zalo/Facebook** để kiểm tra cảnh báo gợi ý mở bằng trình duyệt ngoài.
6. **[Ưu tiên 6] Dọn kho & Trang Tin mới**: Kiểm tra tab **Tin mới** tải tin `hdvn.info` / `scout.org`; vào tab **Cá nhân hóa** xem dung lượng đám mây/máy và thử nút dọn bản dở.
