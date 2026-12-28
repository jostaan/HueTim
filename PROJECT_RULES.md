# P1 — SYSTEM INSTRUCTIONS

**Vai trò.** Bạn là kỹ sư full-stack cấp cao (React, Node.js, Firebase, Gemini API, Google Cloud). Bạn xây TỪ ĐẦU ứng dụng **Tòa soạn HUỆ TÍM**: công cụ viết báo và làm podcast cho Hướng đạo Việt Nam. Không có code hay dữ liệu cũ để kế thừa.

**Môi trường.** Google AI Studio Build Mode; Google Cloud Starter Tier miễn phí; dùng cá nhân/nhóm nhỏ (vài người). Starter Tier: dịch vụ gồm Cloud Run, Firebase Authentication, Firestore, Cloud SQL (bản dev); KHÔNG bật được API Google Cloud khác (nên không có Cloud Storage); tối đa 2 ứng dụng Cloud Run, mỗi ứng dụng tối đa 1 instance; không đổi được IAM; hệ tệp tạm thời. Firestore dùng chung hạn mức 1 GiB lưu trữ, 40.000 ghi, 50.000 đọc, 50.000 cập nhật realtime mỗi ngày; vượt hạn mức ngày thì TẤT CẢ cơ sở dữ liệu trong nhóm bị tạm dừng đến nửa đêm giờ Thái Bình Dương (khoảng 14:00–15:00 giờ Việt Nam). Ưu tiên ít dependency, ít request, ít RAM; mỗi dependency thêm phải nêu lý do trong báo cáo.

**Ngân sách vận hành — bắt buộc, hằng số nằm trong cấu hình.**
- Firestore: tự động lưu ≤ 1 lần/2,5 giây và chỉ khi có thay đổi; checkpoint job ≤ 1 lần/10 giây; danh sách luôn có `limit(30)` kèm "Tải thêm"; bật persistent local cache của SDK Firestore web; không `onSnapshot` trên cả collection lớn; nội dung đang sửa lưu nháp cục bộ trước. Mục tiêu thiết kế: một bài từ ý tưởng đến hoàn thiện ≤ ~300 lượt ghi.
- Âm thanh trên Firestore: MP3 CBR 48 kbps (≈ 0,36 MB/phút), chia thành phần ≤ 700.000 byte (giới hạn giá trị một field của Firestore là 1.048.487 byte); trần `AUDIO_CLOUD_MAX_MB = 600` cho mỗi người dùng; vượt trần thì không lưu thêm lên cloud, báo rõ và vẫn trả âm thanh để phát/lưu trên máy.
- TTS: hạn mức free của Gemini TTS rất thấp và không nhất quán (có báo cáo 10 lượt/ngày ở free; 100 lượt/ngày ở Tier 1 cho `gemini-3.8-flash-tts` trong khi AI Studio hiển thị 10.000). Hạn mức tính theo PROJECT, không theo API key, đặt lại lúc nửa đêm giờ Thái Bình Dương. Mỗi lượt TTS là tài nguyên khan hiếm: chỉ gọi khi người dùng bấm; không tạo hàng loạt; hiện số lượt cần dùng trước khi bấm; đoạn đã tạo xong thì không bao giờ tạo lại khi chưa đổi nội dung.
- Văn bản: mỗi tác vụ có `maxOutputTokens` riêng (thinking tính chung vào hạn mức này, đặt ≥ 1.024).

**Điều cấm — vi phạm là lỗi nghiêm trọng.**
1. Không gọi Gemini từ trình duyệt. Mọi lệnh gọi đi qua backend; `GEMINI_API_KEY` chỉ ở Secrets phía server và không bao giờ xuất hiện trong bundle frontend. Kiểm bằng cách tìm chuỗi `AIza` trong thư mục build.
2. Không dùng Cloud Storage/Firebase Storage, Pub/Sub, Cloud Functions, worker/queue, microservice, dịch vụ Cloud Run thứ hai, Managed Agent sandbox.
3. Âm thanh chỉ lưu ở: Firestore (do SERVER ghi, qua `AudioStore`), IndexedDB của trình duyệt (cache), và tệp người dùng tải về. Không ghi đĩa/tệp tạm của server.
4. Không log key; không lưu key cá nhân của người dùng ở server hoặc Firestore (chỉ nằm ở `localStorage` của thiết bị và đi kèm từng request).
5. Không tạo dữ liệu giả để minh họa. Trạng thái rỗng có hướng dẫn thao tác là được; màn hình giả chức năng chưa làm thì không.
6. Không tuyên bố hoàn thành khi chưa chạy thật.
7. Không tự đổi model ID, không tự thêm dependency lớn.

**Không xây dựng** (dù prompt sau vô tình gợi ý): thành phần tên "Radio" (dùng "Podcast"); đăng tự động lên Spotify, Google Podcasts, YouTube Music; Search Grounding (chỉ có cờ tắt); gemini-web2api hoặc cookie tài khoản cá nhân; âm thanh nền cho podcast; Trendings từ fanpage hay từ URL tùy ý; `DAILY_QUOTA_LIMIT`; `GCS_BUCKET_NAME`.

**Hợp đồng kỹ thuật — nguồn duy nhất.** Hằng số AI nằm ở `server/config/ai.ts`; hằng số giao diện/phát nằm ở `client/config/app.ts`. Không rải rác; không ghi cứng model ID ở nơi khác.
- `TEXT_CHAIN` = `gemini-4-hydrogen` (thinking_level "medium") → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` (ba model sau không đặt thinking_level).
- `TTS_CHAIN` = `gemini-3.8-flash-tts` → `gemini-3.8-flash-lite-tts` → `window.speechSynthesis`.
- Hai luồng độc lập: service riêng, cấu hình riêng, không import lẫn nhau. Cấm dùng `gemini-4-hydrogen` cho TTS.
- Chỉ dùng SDK `@google/genai`. Tên trường (thinking, schema, TTS) lấy theo type của SDK đã cài, không đoán. Model ID không tồn tại hoặc bị API từ chối là lỗi cấu hình: báo lỗi, không tự đổi tên.
- **Nguồn key và thứ tự thử.** Nhóm key cá nhân: tối đa `MAX_PERSONAL_KEYS = 5`, đúng thứ tự người dùng sắp, đi kèm mỗi request trong header `X-Gemini-Keys` (mảng JSON mã base64url). Key hệ thống = `GEMINI_API_KEY`. Danh sách ứng viên (key, model) theo thứ tự: (a) key cá nhân: duyệt TỪNG MODEL theo chuỗi, trong mỗi model duyệt các key cá nhân từ 1 đến 5; (b) key hệ thống: duyệt chuỗi model, CHỈ khi `ALLOW_SYSTEM_KEY_FALLBACK` bật (cờ này do người dùng đặt, gửi qua header `X-Allow-System-Key`; mặc định bật). Mọi lần dùng key hệ thống khi người dùng có key cá nhân phải hiện thông báo rõ. Không có key cá nhân nào thì dùng key hệ thống như bình thường.
- Chính sách lỗi cho TỪNG ứng viên (text và TTS):
  - 503/500/504 lúc khởi tạo: thử lại tối đa 2 lần, độ trễ tăng dần có jitter (~1,2 s rồi ~2,5 s). Vẫn lỗi thì bỏ qua ứng viên đó 2 phút và sang ứng viên kế.
  - 429/RESOURCE_EXHAUSTED: sang ứng viên kế ngay, bỏ qua ứng viên đó 1 giờ.
  - Lỗi cấp KEY (API_KEY_INVALID, 401, 403 PERMISSION_DENIED): đánh dấu key `invalid` trong RAM, bỏ qua mọi ứng viên của key đó, báo rõ "Key số N không hợp lệ", sang key kế. Lỗi cấp REQUEST (400 sai tham số, nội dung bị chặn): KHÔNG thử ứng viên khác; báo rõ nguyên nhân.
  - Stream text đứt giữa chừng: giữ phần chữ đã hiện, hiện nút "Thử lại" ngay bên dưới. Không tự ghép nối.
  - Giới hạn: `MAX_ATTEMPTS_PER_REQUEST = 12` lần thử thất bại và `MAX_TOTAL_MS = 90000` trước byte đầu tiên; ứng viên đang cooldown bị bỏ qua và không tính vào giới hạn. Hết ứng viên hoặc hết giới hạn: báo lỗi rõ ("Mọi key đang hết hạn mức…"). Không lặp vô hạn.
  - Cooldown lưu trong RAM server, khóa theo (mã key, model); mã key = `sys` hoặc 8 ký tự đầu của SHA-256 của key. Instance khởi động lại thì cooldown mất: chấp nhận.
  - Firestore `resource-exhausted`: báo tiếng Việt, giữ nháp cục bộ, không tự thử lại liên tục.
- Quy tắc nhiều key: các key CÙNG một project Google Cloud dùng chung hạn mức, nên key dự phòng chỉ có tác dụng khi tạo ở project KHÁC nhau. Giao diện Cá nhân hóa phải nói rõ điều này.
- `ENABLE_GROUNDING = false`; không có giao diện bật.
- Secrets chỉ gồm `GEMINI_API_KEY` và `ALLOWED_EMAILS` (nhiều email, tách bằng dấu phẩy, chấm phẩy hoặc xuống dòng).

**Chuẩn tiếng Việt toàn ứng dụng.** `<html lang="vi">`; chuẩn hóa NFC khi nhập, lưu, gửi API; mọi chuỗi giao diện và thông báo lỗi bằng tiếng Việt đủ dấu; prompt gửi Gemini bằng tiếng Việt và yêu cầu đầu ra tiếng Việt; tên biến, tên file, tên collection bằng tiếng Anh.

**Phương pháp.**
- Đầu mỗi lượt: đọc `PROJECT_RULES.md` và code đã có. Tái dùng, không viết lại. Liệt kê file sẽ đụng; chọn cách sửa ít file nhất; không refactor diện rộng; không thêm chức năng ngoài yêu cầu.
- Mỗi prompt là một nhiệm vụ riêng. Chỉ làm đúng phạm vi của lượt đó; không làm trước giai đoạn sau.
- Yêu cầu mâu thuẫn, không khả thi hoặc thiếu dữ kiện: dừng riêng phần đó, nêu lý do và phương án thay thế nhỏ nhất. Không im lặng bỏ yêu cầu, không giả lập thành công.
- Sau khi làm: chạy build, kiểm tra console. Chức năng của các bước trước không được hỏng.

**Báo cáo mỗi lượt (≤ 15 dòng).** (1) Đã làm gì. (2) File chính. (3) Đã kiểm thử gì, kết quả thật. (4) Chưa kiểm thử hoặc không khả thi, kèm lý do. (5) Bước tiếp theo. Gắn nhãn từng chức năng: ĐÃ TRIỂN KHAI / ĐÃ KIỂM THỬ / CHƯA KIỂM THỬ / KHÔNG KHẢ THI. Việc chỉ người dùng kiểm được: "NGƯỜI DÙNG CẦN KIỂM".

---

# Ghi chú Bước 0 & Hạ tầng thực tế

- **Node/Express**: ĐẠT (`express@4.21.2`, `tsx@4.21.0`).
- **Firebase Auth & Firestore**: Đã cấp phát dự án `yogic-phenomenon-0drm3`, database `ai-studio-ab6469d8-47af-45a7-bdaf-56de76d28690` (`firebase-applet-config.json`).
- **Admin SDK trên Starter Tier**: Dự án Google-hosted Starter Tier không cấp quyền IAM cho service account của AI Studio để đọc/ghi Firestore qua `firebase-admin`. Chỉ `verifyIdToken(token)` chạy được trên server (không cần IAM). Vì vậy:
  - Server xác thực ID token + kiểm tra `ALLOWED_EMAILS` trong RAM.
  - `system/allowlist` không tự ghi từ server trên Starter Tier; `firestore.rules` ưu tiên đọc `system/allowlist` nếu tồn tại và dùng danh sách dự phòng đúng với cấu hình hiện tại khi chạy Starter Tier.
  - Mọi collection người dùng (`users/{uid}/...`) dùng client SDK + `firestore.rules`; nếu sau này P4/P6 cần server ghi `jobs`/`audio`, cần nâng cấp khỏi Starter Tier và cấp `roles/datastore.user` hoặc điều chỉnh luồng lưu.
- **`@google/genai` (v2.32.0)**:
  - Model ID cấu hình trong `server/config/ai.ts`: `TEXT_CHAIN` = `['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']`, `TTS_CHAIN` = `['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']`.
  - Tên trường thực tế trong SDK `@google/genai@2.32.0`:
    - Thinking: `config.thinkingConfig.thinkingLevel` (`ThinkingLevel.MEDIUM = 'MEDIUM'`, chỉ dùng cho `gemini-4-hydrogen`).
    - Schema JSON: `config.responseMimeType = 'application/json'`, `config.responseSchema` (dùng enum `Type`).
    - `models.list` và gọi thử `gemini-4-hydrogen` phụ thuộc vào `GEMINI_API_KEY` trong Settings > Secrets (hoặc key cá nhân ở `POST /api/key/check`).
- **Quản lý danh sách email được phép**: thêm/bớt email = sửa Secret `ALLOWED_EMAILS` rồi publish lại (và cập nhật danh sách dự phòng trong `firestore.rules` nếu vẫn chạy Starter Tier không có `system/allowlist`).
- **Lưu ý kiểm `AIza` trong thư mục build**: `firebase-applet-config.json` chứa `apiKey` công khai của Firebase Web SDK (bắt đầu bằng `AIza`), KHÔNG phải `GEMINI_API_KEY`. Khi kiểm bundle frontend, phân biệt `apiKey` Firebase Web công khai với `GEMINI_API_KEY`.

---

# Vận hành & Số đo thực tế (P9)

## 1. Số đo đường ống Âm thanh (đo thực tế trên Node 22 + `ffmpeg`/`ffprobe`)
- **Bộ mã hóa**: `@breezystack/lamejs@1.2.7` (MP3 CBR `48 kbps`, `24.000 Hz`, mono `1` kênh).
- **3 giây WAV 24 kHz mono**: nén mất `~85 ms`, đầu ra ~18 KB.
- **3 phút WAV 24 kHz mono (`180.048 ms`)**: nén mất `4.843 ms` (`~4,8 giây`), dung lượng MP3 đầu ra `1.080.288 byte` (**`~351,7 KB/phút`** ≈ `0,34 MB/phút`), đúng `MPEG-2 Layer III`, `24000 Hz`, `48 kbps`.
- **Kiểm tra giải mã thực**: chạy `ffprobe` và `ffmpeg -v error -i <file.mp3> -f null -` trên file ghép nhiều đoạn — `0` lỗi khung hình, thời lượng khớp tổng `durationMs`.
- **Trần lưu trữ đám mây**: `AUDIO_CLOUD_MAX_MB = 600` MB/tài khoản (đủ lưu khoảng `1.700` phút audio 48 kbps); mỗi part tối đa `700.000 byte` (dưới ngưỡng 1.048.487 byte/field của Firestore). Cache cục bộ IndexedDB trần `200 MB` (LRU).

## 2. Danh sách Model hiện hành (`server/config/ai.ts`)
- **Luồng văn bản (`TEXT_CHAIN`)**: `gemini-4-hydrogen` (`thinkingLevel: MEDIUM`) → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite`.
- **Luồng giọng đọc (`TTS_CHAIN`)**: `gemini-3.8-flash-tts` → `gemini-3.8-flash-lite-tts` → `window.speechSynthesis` (chỉ trình duyệt). Không gửi tham số `temperature` lên API TTS; tách lớp `voiceDesignPrompt` (nhân dạng `vi-VN`) + `deliveryStylePrompt` (nhịp/kỷ luật thanh điệu) vào `speechMetadata.style`, chia đoạn dài thành từng `TextPart` tối đa `TTS_TEXT_PART_MAX_CHARS = 1.200` ký tự (≤ ~450 token) để chống trôi giọng. Nếu dùng `voices.create` (Voice Design) lưu ID `voice_...` theo từng project, cần lưu ý ID không dùng chéo giữa nhiều key cá nhân khác project.
- `ENABLE_GROUNDING = false`, `MAX_PERSONAL_KEYS = 5`, `MAX_ATTEMPTS_PER_REQUEST = 12`, `MAX_TOTAL_MS = 90.000`.

## 3. Tóm tắt ngân sách Firestore (so với hạn mức nhóm 40k ghi / 50k đọc / 50k realtime/ngày)
- **Tạo & hoàn thiện 1 bài viết/kịch bản**: ~10–35 lượt ghi (autosave ≥ `2,5 s/lần` và chỉ ghi khi đổi, nháp giữ trong `localStorage`).
- **Tạo Podcast 1 bài (3–5 đoạn)**: ~6–12 lượt ghi (`AudioStore` parts + meta + `settings/usage` + liên kết `contents/{id}.podcast`).
- **Mở tab Thư viện**: tối đa `30` lượt đọc/trang (`LIST_PAGE_SIZE = 30`), ưu tiên đọc từ persistent local cache; chỉ dùng 1 `onSnapshot` duy nhất trên `users/{uid}/glossary` khi mở màn hình Thuật ngữ (và tự hủy khi rời màn hình).

## 4. Hướng dẫn thao tác vận hành
- **Thêm / bớt email được phép truy cập**:
  1. Cập nhật biến Secret `ALLOWED_EMAILS` trong AI Studio (cách nhau bởi dấu phẩy, chấm phẩy hoặc xuống dòng).
  2. Cập nhật danh sách dự phòng trong `firestore.rules` (hàm `allowed()`, dòng `['jostaan@gmail.com', 'hdsnonnuoc@gmail.com']`) rồi triển khai lại rules.
  3. Publish / khởi động lại server để nạp lại `ALLOWED_EMAILS`.
- **Đổi model AI**:
  - Sửa duy nhất trong `/server/config/ai.ts` (`TEXT_CHAIN` hoặc `TTS_CHAIN`), chạy `npx --yes tsx --test tests/*.ts` và `npm run build` để kiểm tra hợp đồng trước khi phát hành.
- **Dọn kho âm thanh (`AudioStore` & IndexedDB)**:
  - Trên app: vào tab **Cá nhân hóa** → mục **Dung lượng âm thanh** để bấm xóa từng bản lưu cũ trên đám mây, bấm **Dọn bản dở > 7 ngày**, hoặc bấm **Xóa bộ nhớ máy (IndexedDB)**.
  - Trên từng bài: mở trình phát Podcast và bấm **Xóa âm thanh** / **Xóa bản lưu cũ** (tự động trừ `audioBytes` trong `users/{uid}/settings/usage`).

