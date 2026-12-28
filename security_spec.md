# Security Specification — Tòa soạn HUỆ TÍM

## 1. Data Invariants
1. **Master Allowlist Gate**: Mọi truy cập Firestore của người dùng yêu cầu `request.auth != null`, `request.auth.token.email_verified == true`, và `email.lower()` nằm trong `system/allowlist` (hoặc danh sách dự phòng trên Starter Tier khi chưa có tài liệu `system/allowlist`).
2. **User Isolation**: Mọi dữ liệu nghiệp vụ nằm dưới `users/{uid}/...` và chỉ chủ sở hữu (`request.auth.uid == uid`) được đọc/ghi.
3. **Server-Only Collections**: `users/{uid}/jobs`, `users/{uid}/audio`, `users/{uid}/audio/{audioId}/parts`, `users/{uid}/settings/usage` chỉ server ghi (`allow write: if false;` đối với client).
4. **System Isolation**: `system/**` cấm hoàn toàn client đọc và ghi.
5. **Size & Schema Bounds**: `contents.text <= 60000` ký tự; mọi chuỗi có giới hạn độ dài rõ ràng; không chấp nhận trường lạ (anti-shadow-field) hoặc key cá nhân trong Firestore.

## 2. "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{uid}/contents/c1`.
2. Authenticated user with `email_verified: false` reading `/users/{uid}/settings/profile`.
3. Third-party Google account (`other@gmail.com`, `email_verified: true`) reading/writing `/users/{theirUid}/glossary/g1`.
4. Allowed user `uid1` trying to read/write `/users/{uid2}/contents/c1` (cross-user access).
5. Allowed user writing to `/system/allowlist` or reading `/system/allowlist`.
6. Allowed user writing to `/users/{uid}/jobs/j1`.
7. Allowed user writing to `/users/{uid}/audio/a1` or `/users/{uid}/audio/a1/parts/0-0`.
8. Allowed user writing to `/users/{uid}/settings/usage`.
9. Allowed user writing a `Content` document with `text` > 60,000 characters.
10. Allowed user writing a shadow field (`isAdmin: true` or `geminiApiKey: "AIza..."`) into `settings/profile` or `glossary/{id}`.
11. Allowed user mutating immutable `createdAt` during `update` on `glossary/{id}` or `contents/{id}`.
12. Allowed user creating a document with forged past/future `createdAt` not equal to `request.time`, or an oversized document ID (> 128 chars or invalid chars).
