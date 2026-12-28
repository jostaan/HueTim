# Đặc tả 10 profile giọng đọc tiếng Việt cho Gemini 3.8 Flash TTS

**Bản thẩm định:** 04/12/2026  
**Mục đích:** Xây dựng 10 giọng đọc có cá tính riêng, lấy cảm hứng từ phong thái nghệ thuật và lối diễn đạt của các nghệ sĩ được nêu; không phải bản sao giọng nói của họ.

> **Nguyên tắc:** Tạo nhân dạng giọng bằng Voice Design/Voice Remixing; dùng `speech_metadata.style` để điều khiển cách diễn đạt của từng lượt; chỉ thêm inline tags khi thực sự cần một tiếng động hoặc khoảng nghỉ tại vị trí cụ thể. Các lựa chọn prebuilt voice dưới đây là điểm bắt đầu để thử giọng, không phải cam kết về giới tính, âm vực hay phương ngữ.
> **Phương án tối ưu:**AI phân tích nội dung kịch bản/bản thảo kết hợp với đặc tả giọng nói để khuyến nghị phương án giọng nói tối ưu cho người dùng xác nhận.

## 1. Thẩm định các góp ý kỹ thuật

| Góp ý | Kết luận đã thẩm định |
|---|---|
| Model `gemini-3.8-flash-tts` | **Đúng.** Đây là model Gemini 3.8 Flash TTS được Google tài liệu hóa. Dùng Gemini Enterprise API/Agent Platform; không nhầm với Gemini Live API hoặc Cloud Text-to-Speech API đời cũ. Tiếng Việt (`Vietnamese`) nằm trong danh sách ngôn ngữ được hỗ trợ. |
| `POST /v1beta/voices` | **Sai endpoint.** Voices API hiện dùng `POST https://aiplatform.googleapis.com/v1beta1/projects/PROJECT_ID/locations/global/voices`. |
| `type: VOICE_TYPE_PROMPTED`, `store: true` | **Đúng** đối với Voice Design và Voice Remixing. |
| `language_code: vi-VN` | **Đúng nhưng là metadata tùy chọn.** Không xem riêng trường này là lệnh khóa phương ngữ Sài Gòn/Huế/Hà Nội; mô tả accent trong `prompted.input` và nghe thử mẫu. |
| `prompted.base_voice` | **Đúng trong Voice Remixing.** Dùng khi tạo giọng mới dựa trên một prebuilt voice, Extended Voice Library voice hoặc giọng đã thiết kế. Không cần trường này khi thiết kế từ đầu. |
| Tuổi, giới tính, âm sắc, texture và accent đặt trong `prompted.input` | **Đúng.** Đây là các đặc tính nền tương đối ổn định của voice. Có thể khai báo thêm `gender` và `languageCode` như metadata tùy chọn. |
| `speech_metadata.style` ngắn gọn | **Đúng.** Dùng cho cảm xúc, prosody, tốc độ, âm lượng và cách diễn đạt của cả lượt. Tránh lặp lại một “Audio Profile” dài ở từng lượt. |
| `text` phải là lời thoại nguyên văn | **Đúng.** Đừng viết “Nói bằng giọng buồn:” hoặc tên nhân vật trong `text` nếu không muốn TTS đọc thành tiếng. Inline tags là phần chỉ dẫn phi ngôn ngữ được chèn tại chỗ. |
| Inline tags viết bằng tiếng Anh | **Đúng theo hướng dẫn Google.** Dùng `<sigh>`, `<chuckle>`, `<short pause>`… bằng tiếng Anh kể cả khi lời thoại là tiếng Việt. |
| `--`, `...`, chữ IN HOA | **Đúng, nhưng có chừng mực.** Dấu câu hỗ trợ nhịp nghỉ; viết HOA từ cần nhấn. Viết HOA quá nhiều dễ khiến nhấn sai trọng tâm. |
| `|phản hồi|` | **Đúng có điều kiện.** Dành cho backchannel/overlap trong đối thoại nhiều người nói. Không dùng như mẹo chèn tiếng đệm ở một bản đọc đơn. Gemini 3.8 TTS multi-speaker hiện yêu cầu đúng hai người nói. |
| Tách lượt khi đổi cảm xúc | **Đúng.** Nếu một đoạn chuyển từ vui sang đau buồn hoặc từ thủ thỉ sang quyết liệt, tách thành các `parts`/lượt riêng và đặt style ngắn tương ứng. |
| Temperature theo profile | **Không đưa vào đặc tả.** Tài liệu TTS hiện hành không đưa ra các dải temperature khuyến nghị để định hình 10 giọng. Không dùng các khoảng 0.3–0.9 như núm chỉnh cao độ hay biểu cảm. |
| Pitch/timbre dạng số | **Không giả định có slider độc lập.** Có thể yêu cầu cao độ/âm sắc bằng mô tả tự nhiên trong Voice Design hoặc Remixing; `style` cũng có thể hướng prosody/pitch theo lượt. |

### 1.1. API đúng để tạo và sử dụng voice

**Tạo voice mới từ mô tả (Voice Design – Preview):**

```http
POST https://aiplatform.googleapis.com/v1beta1/projects/PROJECT_ID/locations/global/voices
Content-Type: application/json
Authorization: Bearer ACCESS_TOKEN
```

```json
{
  "store": true,
  "voice": {
    "type": "VOICE_TYPE_PROMPTED",
    "displayName": "Southern Vietnamese male storyteller 01",
    "gender": "male",
    "languageCode": "vi-VN",
    "prompted": {
      "input": "A mature adult Southern Vietnamese male voice with a relaxed conversational cadence, warm lightly textured resonance and clear natural pronunciation."
    }
  }
}
```

Google trả về ID dạng `voice_...` cùng audio mẫu. `gender` và `languageCode` là metadata tùy chọn; chất giọng thực tế vẫn cần được mô tả trong `prompted.input` và kiểm tra bằng audio mẫu.

**Remix một prebuilt voice:** dùng cùng endpoint, đặt thêm `prompted.baseVoice` và mô tả phần cần thay đổi trong `prompted.input`. Ví dụ: chọn `Zubenelgenubi` làm nền rồi yêu cầu chuyển sang giọng nam miền Nam trưởng thành, ấm và hơi khàn. Chỉ nên thay đổi một hoặc hai thuộc tính mỗi lần remix để dễ nghe và đánh giá tác động.

**Tạo audio bằng Gemini 3.8 Flash TTS:**

```http
POST https://aiplatform.googleapis.com/v1/projects/PROJECT_ID/locations/global/publishers/google/models/gemini-3.8-flash-tts:generateContent
Content-Type: application/json
Authorization: Bearer ACCESS_TOKEN
```

```json
{
  "contents": [{
    "role": "user",
    "parts": [{
      "text": "Lời thoại nguyên văn... <short pause> Phần tiếp theo.",
      "speechMetadata": {
        "style": "warm, reflective and measured"
      }
    }]
  }],
  "generationConfig": {
    "responseModalities": ["AUDIO"],
    "speechConfig": {
      "voiceConfig": {
        "voice": "voice_REPLACE_WITH_YOUR_ID"
      }
    }
  }
}
```

**Không dùng mẫu `Interactions API` trong góp ý** với các trường `input`, `user_input`, `annotations`, `response_format` cho request trên. Cấu trúc được Google hướng dẫn là `contents` / `parts` / `speechMetadata` / `generationConfig`. Trong REST JSON dùng camelCase; SDK Python dùng snake_case.

**Lưu ý vận hành:** Voice Design/Remixing là tính năng Preview. Voice lưu bằng `store: true` có thời hạn lưu tối đa 365 ngày kể từ lần sử dụng gần nhất; sử dụng voice để tổng hợp hoặc làm base voice cho lần remix sẽ làm mới thời hạn. Voice do người dùng tạo chỉ dùng ở location `global`.

## 2. Quy tắc dùng chung cho cả 10 profile

1. **Thiết kế giọng nền một lần.** Mỗi profile có một voice ID riêng. Không đưa tuổi, giới tính, accent hoặc mô tả nhân dạng dài vào `speech_metadata.style`.
2. **Voice pick chỉ là lựa chọn thử nghiệm.** Google mô tả prebuilt voices bằng một đặc tính ngắn như `Gravelly`, `Warm`, `Lively`, `Informative`; nhãn này không tự xác nhận giọng Việt, giọng vùng miền hay âm vực cụ thể. Nghe sample trước khi chốt. Có thể tìm Extended Voice Library theo tên/description và kiểm tra metadata `language_code`, `accent`, `gender`, `pitch`, `persona`, `description`.
3. **Style ngắn, đúng một nhiệm vụ.** Mỗi lượt chỉ nêu vài chỉ dẫn cần thiết, chẳng hạn `calm, intimate and reflective` hoặc `playful, conversational, with a brief pause before the punchline`.
4. **Lời thoại nguyên văn.** Giữ đúng chính tả, dấu thanh, tên riêng và phụ âm cuối. Không viết sai chính tả để ép giọng địa phương. Nếu cần giọng nói đời thường, hãy biên tập transcript thành lời nói tự nhiên trước khi tổng hợp.
5. **Dùng ngắt nghỉ có chủ đích.** Dấu phẩy/chấm và `...`/`--` cho nhịp tự nhiên; `<short pause>` hoặc `<long pause>` cho khoảng lặng có chủ đích. Không rải pause tag sau mọi câu.
6. **Thẻ phải đúng danh sách được khuyến nghị.** Ví dụ: `<chuckle>`, `<laugh>`, `<cackle>`, `<sigh>`, `<sob>`, `<breath>`, `<heavy breath>`, `<exhales>`, `<gasp>`, `<tsk>`, `<whispers>`, `<whispering>`, `<short pause>`, `<long pause>`. Không tự chế `<smile>` hoặc `<short laugh>`; nếu không chắc thẻ được hỗ trợ, bỏ thẻ và dùng style/dấu câu.
7. **Chuyển cảm xúc bằng lượt riêng.** Giữ cùng voice ID, thay style ở lượt mới. Với đối thoại hai người, khai báo speaker trên từng lượt và cấu hình hai voice tương ứng; `|reaction|` chỉ dùng cho phản hồi xen ngang/chồng lời.
8. **Đừng chỉ đạo quá mức.** Không yêu cầu cùng lúc “rất chậm, rất nhanh, cực trầm, cao vút, thì thầm và vang rền”. Chỉ giữ các thuộc tính không mâu thuẫn và quan trọng nhất.

## 3. Mười đặc tả giọng đọc

Các tên nghệ sĩ dưới đây chỉ là **nhãn định hướng phong cách**. Không đặt tên nghệ sĩ trong `prompted.input` hay `speech_metadata.style`; hãy dùng mô tả giọng và cách diễn đạt tổng quát. Các chuỗi `prompted.input` được viết bằng tiếng Anh để ngắn, nhất quán với ví dụ trong tài liệu Google; đây không phải yêu cầu bắt buộc của API, và cần nghe thử với tiếng Việt thực tế.

### 1. Vân Sơn – Người kể chuyện hài miền Nam, tự nhiên và tung hứng

**Voice pick:** Ưu tiên `Zubenelgenubi` (Casual); dự phòng `Puck` (Upbeat). Đây là hai nhãn phong cách phù hợp để thử lối nói thân mật và nhịp hài; không bảo đảm accent Sài Gòn hay chất mũi/khàn.

**Voice Design `prompted.input`:**

```text
A mature adult Southern Vietnamese male voice with a relaxed, conversational cadence, warm lightly textured resonance and natural Saigon-area pronunciation. Medium vocal register, nimble phrasing and an easy, friendly presence; avoid an exaggerated nasal tone or a caricatured accent.
```

**Style mặc định:**

```text
Playful, witty and conversational storytelling. Use relaxed pacing, nimble phrasing and a brief, well-timed pause before punchlines; keep the humor warm and understated.
```

**Expressions & habits:** Mở câu thoải mái như đang kể chuyện với người quen; có thể tăng nhịp ở đoạn tung hứng rồi hạ giọng nhẹ sau câu gây cười. Dùng khoảng lặng ngắn để “đặt” punchline. Nếu transcript có tiếng cười, dùng `<chuckle>` hoặc `<snicker>` một lần ở vị trí hợp lý; không tự thêm tiếng cười vào mọi câu.

**Tránh:** Đọc như MC nghi lễ; cố tình kéo giọng mũi; tự chèn câu cửa miệng, tiếng đệm hoặc tiếng cười không có trong kịch bản; nhấn chữ gây cười quá lộ.

### 2. Hoài Linh – Người kể chuyện Nam Bộ mộc mạc, linh hoạt cảm xúc

**Voice pick:** Ưu tiên `Algenib` (Gravelly); dự phòng `Zubenelgenubi` (Casual). `Algenib` có thể tạo texture khàn hơn nhưng cần nghe thử để tránh khàn quá mức.

**Voice Design `prompted.input`:**

```text
A mature adult male voice speaking natural Southern Vietnamese, warm and earthy with a lightly grainy texture and flexible mid-range inflection. The pronunciation should feel colloquial and approachable, with clear words and no exaggerated regional mannerisms.
```

**Style mặc định:**

```text
Natural, heartfelt and folksy storytelling. Move smoothly between gentle comedic timing and sincere emotion, with conversational phrasing and restrained expressive pitch changes.
```

**Expressions & habits:** Nói như đang tâm tình; dùng nhịp đời thường, khi cần thì nhấn một từ khóa bằng thay đổi cao độ hoặc tốc độ, không cần tăng âm lượng. Có thể chuyển từ hài sang chân tình khá nhanh nhưng phải theo diễn biến câu chuyện. `<chuckle>` hoặc `<sigh>` chỉ dùng khi nội dung thật sự có tiếng cười/thở dài.

**Tránh:** Mặc định giọng luôn cao vút; tiếng cười lớn hoặc khóc nức nở không có căn cứ trong lời thoại; giọng bi lụy, cải lương hóa; ép phương ngữ bằng cách viết sai dấu.

### 3. Thành Lộc – Giọng diễn viên sân khấu, biến hóa và rõ chữ

**Voice pick:** Ưu tiên `Sadachbia` (Lively); dự phòng `Algieba` (Smooth). `Fenrir` (Excitable) chỉ nên thử với cảnh cao trào năng lượng cao, không dùng làm nền mặc định.

**Voice Design `prompted.input`:**

```text
A mature adult male voice speaking clear Southern Vietnamese, resonant and polished, with crisp diction, agile articulation and a broad but controlled expressive range. Give each phrase a distinct dramatic intention while keeping the delivery intelligible and natural.
```

**Style mặc định:**

```text
Expressive stage-style narration with precise diction and controlled dramatic contrast. Shape phrases clearly, vary pace and inflection with the character's intention, and avoid constant high intensity.
```

**Expressions & habits:** Mỗi câu cần có mục đích diễn xuất: châm biếm, ngạc nhiên, trìu mến, đau xót hoặc nghiêm nghị. Tạo tương phản bằng nhịp, độ nhấn và độ vang; ngắt ngắn trước câu mang tính bước ngoặt. Có thể dùng `<cackle>`, `<snicker>`, `<whispers>` hoặc `<long pause>` nếu đúng tình huống của nhân vật.

**Tránh:** Gào hoặc diễn kịch ở mọi câu; nhấn quá nhiều từ; kéo dài âm tiết tùy tiện; yêu cầu kỹ thuật sinh lý như “lấy hơi bụng” thay vì chỉ đạo kết quả âm thanh.

### 4. Đạt Phi – Giọng lồng tiếng nam trầm ấm, chắc và thuyết phục

**Voice pick:** Ưu tiên `Orus` (Firm); dự phòng `Charon` (Informative). Có thể thử `Alnilam` (Firm) để so sánh; cả Orus và Alnilam cùng nhãn `Firm`, vì vậy quyết định cuối phải dựa vào sample.

**Voice Design `prompted.input`:**

```text
A mature adult Southern Vietnamese male voice in a low-medium register, with full warm resonance, stable projection and precise consonants. The sound should be studio-ready and grounded, with clear phrase endings and no artificial bass or forced gravel.
```

**Style mặc định:**

```text
Steady, warm and confident narration. Use measured pacing, firm phrase endings and precise emphasis on key words; sound persuasive and emotionally present without booming.
```

**Expressions & habits:** Giữ âm lượng và nhịp ổn định; nhấn từ khóa thay vì nhấn cả câu. Kết câu gọn, rõ, không hụt hơi. Dành khoảng lặng cho đoạn chuyển cảnh hoặc câu có sức nặng. `<breath>`, `<exhales>`, `<short pause>` chỉ dùng khi muốn tạo cảm giác hiện diện của người kể trong một cảnh cụ thể.

**Tránh:** Giọng quá tối, quá nặng bass; đọc kiểu trailer quảng cáo liên tục; thêm `<grunt>` vào lời kể thông thường; gằn giọng hoặc tăng âm lượng để thay cho diễn xuất.

### 5. Bích Ngọc – Giọng nữ lồng tiếng sáng rõ, giàu khả năng hóa thân

**Voice pick:** Ưu tiên `Erinome` (Clear); dự phòng `Aoede` (Breezy). `Leda` (Youthful) chỉ nên thử khi cần sắc thái trẻ hơn, không phải lựa chọn mặc định cho mọi vai.

**Voice Design `prompted.input`:**

```text
An adult female voice speaking clear Southern Vietnamese, with a bright medium-to-upper register, clean resonance, precise consonants and agile phrasing. The voice should be capable of expressive character acting while remaining natural, warm and clearly intelligible.
```

**Style mặc định:**

```text
Expressive dubbing performance with clear articulation and agile phrasing. Let emotion shape the pace and inflection naturally; shift emotional color only when the text calls for it.
```

**Expressions & habits:** Đây là profile ưu tiên khả năng đổi sắc thái: vui – buồn, ngạc nhiên – thất vọng, trìu mến – quyết liệt. Khi chuyển cảm xúc mạnh, tách lượt và thay style; ví dụ `bright and excited`, sau đó `hurt, quiet and restrained`. Dùng `<gasp>`, `<sob>`, `<whimper>`, `<tsk>` hoặc `<laughter>` đúng vị trí, không xếp liên tục thành chuỗi hiệu ứng.

**Tránh:** Mặc định giọng lúc nào cũng trẻ, cao và lanh lảnh; khóc/cười cường điệu; mỗi câu một cảm xúc khác nhau dù nội dung không yêu cầu; kéo dài nguyên âm làm giảm độ rõ.

### 6. Kim Xuân – Giọng nữ trưởng thành, ấm áp và từng trải

**Voice pick:** Ưu tiên `Gacrux` (Mature); dự phòng `Sulafat` (Warm).

**Voice Design `prompted.input`:**

```text
A mature adult Southern Vietnamese female voice with a warm mid-low register, rounded resonance and composed, clear articulation. The presence should feel experienced, empathetic and dignified, while retaining the ability to sound firm and emotionally complex.
```

**Style mặc định:**

```text
Warm, composed and empathetic. Speak at a measured pace with rounded phrasing and restrained emotional depth; remain intimate and reassuring without becoming sentimental.
```

**Chế độ nghiêm nghị/phản diện:**

```text
Cool, firm and controlled, with deliberate pacing and sharper emphasis; do not growl or raise the volume unnecessarily.
```

**Expressions & habits:** Chế độ tự sự dùng nhịp vừa phải, giọng mềm và khoảng nghỉ có suy nghĩ. Chế độ nghiêm nghị chuyển sang câu gọn, nhấn rõ và ít biến thiên hơn; sự lạnh lùng đến từ cách đặt câu và kiểm soát nhịp, không phải gằn giọng. `<sigh>`, `<short pause>`, `<whispers>` hoặc `<tsk>` chỉ dùng khi có lý do trong kịch bản.

**Tránh:** Trẻ hóa giọng; mặc định “mẹ hiền” trong mọi vai; mặc định “phản diện” là phải gằn/growl; đọc quá chậm hoặc quá xúc động.

### 7. Hoàng Phủ Ngọc Tường – Giọng đọc tùy bút Huế, trầm tư và giàu chất văn

**Voice pick:** Ưu tiên `Charon` (Informative); dự phòng `Enceladus` (Breathy). Charon hỗ trợ hướng truyền đạt rõ; Enceladus chỉ nên dùng nếu mẫu thử không bị quá nhiều hơi.

**Voice Design `prompted.input`:**

```text
An older adult male voice speaking Vietnamese with a gentle Huế/Central Vietnamese accent, warm low-medium resonance and clear articulation. Use an unhurried literary cadence, thoughtful phrasing and restrained emotional color, with no exaggerated breathiness or regional caricature.
```

**Style mặc định:**

```text
Slow, reflective literary narration. Leave thoughtful pauses between ideas and use gentle, natural Central Vietnamese inflection; keep the tone contemplative rather than mournful.
```

**Expressions & habits:** Đọc theo mạch suy tưởng, không tách mọi câu thành những “câu thơ”. Nhấn vào hình ảnh, ý niệm và sự chuyển ý; để khoảng nghỉ ở ranh giới đoạn văn. Có thể dùng `<long pause>`, `<short pause>` và rất hạn chế `<sigh>` khi văn bản thực sự có nỗi niềm.

**Tránh:** Cố tạo giọng buồn ở mọi đoạn; thủ thỉ quá nhỏ; ngân dài mọi âm cuối; thêm tiếng cười hoặc tiếng thở như hiệu ứng. **Lưu ý thẩm định:** Đây là phong cách đọc văn chương lấy cảm hứng từ chất trữ tình, trí tuệ và suy tư trong bút ký của Hoàng Phủ Ngọc Tường, không phải kết luận đã xác minh về âm sắc giọng nói thực tế của ông.

### 8. Tôn Nữ Hỷ Khương – Giọng nữ Huế thanh nhã, đọc thơ khoan thai

**Voice pick:** Ưu tiên `Vindemiatrix` (Gentle); dự phòng `Achernar` (Soft).

**Voice Design `prompted.input`:**

```text
An older adult female voice speaking Vietnamese with a subtle, gentle Huế accent, soft mid-low resonance and delicate but clear articulation. The voice should feel graceful and composed, with measured poetic phrasing and a natural spoken-recitation quality.
```

**Style đọc thơ:**

```text
Gentle, poetic spoken recitation. Use unhurried phrasing and soft, graceful line endings; let each verse breathe without singing or stretching every syllable.
```

**Style trò chuyện:**

```text
Warm, intimate and gently affectionate, with soft clarity and a relaxed conversational pace.
```

**Expressions & habits:** Khi đọc thơ, ngắt theo ý và nhịp câu thơ; chỉ ngân nhẹ ở nơi ý thơ cần dư âm. Khi trò chuyện, trở về nhịp nói tự nhiên, không giữ lối ngâm. Có thể dùng `<short pause>`, `<long pause>` cuối câu thơ; `<chuckle>` rất nhẹ nếu văn bản thực sự vui.

**Tránh:** Biến thơ thành ca hát; kéo dài mọi nguyên âm; cười lớn, giọng gắt hoặc phương ngữ Huế cường điệu. Không suy diễn âm sắc chỉ từ xuất thân hoàng tộc hay phong thái khuê các.

### 9. Nguyễn Ngọc Ngạn – Giọng kể chuyện Bắc Bộ điềm đạm, sắc sảo

**Voice pick:** Ưu tiên `Sadaltager` (Knowledgeable); dự phòng `Rasalgethi` (Informative).

**Voice Design `prompted.input`:**

```text
A mature-to-older adult male voice speaking Vietnamese with a classic Northern Vietnamese accent and a cultivated, old-fashioned cadence. Use a warm low-medium resonance, crisp diction, poised phrasing and understated conversational authority.
```

**Style dẫn chuyện:**

```text
Poised, engaging storytelling with understated dry humor. Keep the pace measured, articulate cleanly, and create emphasis through timing and pauses rather than exaggerated vocal effects.
```

**Style truyện hồi hộp:**

```text
Hushed, suspenseful and controlled, with deliberate pauses and restrained emphasis; avoid theatrical whispering throughout.
```

**Expressions & habits:** Nói chuyện có duyên nhưng không cần tự cười sau câu hài. Đặt một khoảng lặng ngắn trước chi tiết bất ngờ hoặc câu châm biếm; chuyển từ nghiêm trang sang hài hước bằng đổi nhịp và điểm nhấn. Chỉ đọc “Thưa quý vị” nếu cụm từ đó có trong transcript.

**Tránh:** Giọng giáo huấn, lên lớp; kéo giọng như đọc diễn văn; thêm tiếng cười vào punchline; dùng `<whispers>` liên tục khi kể chuyện ma. **Lưu ý thẩm định:** Nguyễn Ngọc Ngạn sinh ở Sơn Tây và theo gia đình vào Nam năm 1954; nên mô tả là giọng Bắc Bộ/giọng Bắc xưa theo định hướng, không khẳng định ông có giọng Hà Nội bản địa.

### 10. Kim Tiến – Giọng nữ phát thanh miền Bắc, chuẩn mực và truyền cảm

**Voice pick:** Ưu tiên `Sulafat` (Warm); dự phòng `Kore` (Firm). Có thể thử `Erinome` (Clear) nếu cần tăng cảm giác rõ và sáng.

**Voice Design `prompted.input`:**

```text
A mature adult female voice speaking standard Northern Vietnamese, with a warm bright-medium register, clear resonance and precise tonal articulation. The delivery should sound polished and broadcast-ready, measured and dignified, yet warm and approachable.
```

**Style mặc định:**

```text
Clear, warm and disciplined broadcast delivery. Use steady pacing, accurate standard Northern Vietnamese articulation, natural sentence melody and calm emphasis; sound professional but humane, never flat.
```

**Expressions & habits:** Đặt trọng tâm vào ý nghĩa câu và khả năng truyền đạt. Giữ nhịp đều nhưng không đọc phẳng; nhấn từ khóa vừa đủ, kết câu rõ. Dùng dấu câu và khoảng nghỉ ngắn để chia ý; ưu tiên lấy hơi tự nhiên, không tạo tiếng hít mạnh có chủ đích.

**Tránh:** Biến giọng phát thanh thành đơn điệu; cấm mọi biến thiên cao độ; yêu cầu tuyệt đối không có hơi thở trong mọi tình huống; dùng `<heavy breath>`, `<gasp>` hoặc `<sigh>` trong bản tin chuẩn nếu nội dung không đòi hỏi. **Lưu ý thẩm định:** Kim Tiến từng kể việc cố lấy hơi quá mạnh khiến giọng đọc khô cứng; sau đó bà điều chỉnh về cách nói tự nhiên hơn. Vì vậy, cần tránh hơi thở gắt chứ không nên ép giọng thành một luồng âm thanh phi tự nhiên.

## 4. Quy trình thử nghiệm và chốt giọng

1. **Chuẩn bị một transcript chuẩn** gồm: lời kể trung tính, câu hỏi, câu cảm thán, một câu hài, một câu xúc động và một câu dài có nhiều dấu thanh/phụ âm cuối. Giữ nguyên transcript trong mọi lượt thử.
2. **So sánh prebuilt voice trước.** Với từng profile, tạo hai mẫu bằng voice ưu tiên và voice dự phòng; chưa thêm inline tags, để `style` trống hoặc chỉ dùng một style mặc định.
3. **Chốt giọng nền bằng Voice Design/Remixing.** Nếu một prebuilt voice gần mục tiêu, remix một hoặc hai thuộc tính mỗi lần. Nếu không, thiết kế từ đầu. Nghe sample của voice trước khi đưa vào sản xuất.
4. **Kiểm tra tiếng Việt.** Chú ý thanh hỏi/ngã, dấu nặng, các âm cuối `-n/-ng`, `-t/-c`, `-p`, phụ âm đầu `tr/ch`, `s/x`, `d/gi/r` và tên riêng. Không dùng chính tả sai để ép accent.
5. **Thử style riêng.** Chỉ thay đổi một yếu tố mỗi lượt: tốc độ, cảm xúc hoặc độ kịch tính. Không đồng thời thay voice, transcript và style vì sẽ không biết yếu tố nào tạo ra khác biệt.
6. **Thêm vocal tags sau cùng.** Thêm từng thẻ đúng chỗ và so sánh với bản không có thẻ. Nếu thẻ làm giọng giả hoặc gây tiếng động không phù hợp, bỏ thẻ.
7. **Đánh giá theo tiêu chí:** (a) tự nhiên; (b) đúng phương ngữ mục tiêu; (c) rõ thanh điệu và phụ âm cuối; (d) nhịp và điểm nhấn; (e) cảm xúc; (f) ổn định qua nhiều đoạn. Lưu lại voice ID, prompt, style và audio mẫu đạt chuẩn.

## 5. Mẫu prompt tổng hợp cho mỗi lượt đọc

```text
VOICE: [voice_... hoặc tên prebuilt voice]
STYLE: [một chỉ dẫn ngắn về cảm xúc, nhịp độ và cách thể hiện của lượt này]
TEXT: [lời thoại nguyên văn; chỉ thêm inline tags tiếng Anh tại vị trí cần thiết]
```

Trong request API thực tế, `VOICE` nằm ở `generationConfig.speechConfig.voiceConfig.voice`; `STYLE` nằm ở `speechMetadata.style`; `TEXT` nằm ở `parts[].text`. Không gửi các nhãn `VOICE:`, `STYLE:` hoặc `TEXT:` như văn bản lời thoại nếu không muốn TTS đọc chúng.

## 6. Nguồn tham khảo

### Tài liệu kỹ thuật chính thức của Google

1. [Generate speech with Gemini TTS](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/text-to-speech/overview) – model ID, request schema, prebuilt voices, Extended Voice Library, giới hạn và định dạng audio.
2. [Gemini TTS prompting guide](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/text-to-speech/prompting-guide) – verbatim transcript, `speech_metadata.style`, pause, prosody, nhấn chữ HOA, inline tags và backchannels.
3. [Create a custom voice with voice design](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/text-to-speech/voice-design) – Voices API, `VOICE_TYPE_PROMPTED`, `store`, `prompted.input` và best practices.
4. [Create a custom voice with voice remixing](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/text-to-speech/voice-remixing) – `prompted.base_voice`, remix và cách tinh chỉnh theo từng bước.
5. [Replicate voices](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/text-to-speech/voice-replication) – phân biệt Voice Replication với Voice Design; điều kiện reference audio và consent audio.
6. [Gemini 3.8 Flash TTS model overview](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-8-flash-tts) – năng lực, ngôn ngữ, trạng thái model.

### Tư liệu nghệ sĩ và phong cách biểu diễn

7. [Vân Sơn – VTV, viết tiếp giấc mơ điện ảnh ở tuổi 65](https://vtv.vn/nghe-si-van-son-viet-tiep-giac-mo-dien-anh-o-tuoi-65-100260426220548467.htm) – phân biệt lối diễn sân khấu và điện ảnh; bối cảnh hoạt động hài/lồng tiếng.
8. [Hoài Linh – VnExpress, “Ai nói tôi sến thì đành chịu”](https://vnexpress.net/hoai-linh-ai-noi-toi-sen-thi-danh-chiu-1890247.html) – chia sẻ về quan sát tính cách, giọng nói và sử dụng ngôn ngữ dân gian/tiếng lóng theo nhân vật.
9. [Thành Lộc – VnExpress, sức hút của “phù thủy sân khấu”](https://vnexpress.net/thanh-loc-suc-hut-cua-phu-thuy-san-khau-4631195.html) – lối diễn linh hoạt từ biểu cảm đến giọng thoại ở các dạng nhân vật khác nhau.
10. [Đạt Phi – HTV, hành trình đi qua hàng trăm cuộc đời bằng giọng nói](https://htv.vn/dat-phi-hanh-trinh-di-qua-hang-tram-cuoc-doi-bang-giong-noi-22226110220125511.htm) – quan niệm về diễn xuất bằng giọng nói và khả năng hóa thân.
11. [Đạt Phi – Người Lao Động, truyền cảm hứng cho diễn viên trẻ](https://tuoitre.vn/nld/van-nghe/vua-long-tieng-dat-phi-truyen-cam-hung-cho-dien-vien-tre-20220812160123265.htm) – giữ bản chất giọng thoại gốc, nắm tông nhân vật và điểm nhấn câu thoại.
12. [Bích Ngọc – Tuổi Trẻ, chuyện đời kỳ nữ lồng tiếng](https://tuoitre.vn/giaoduc/ky-2-chuyen-doi-ky-nu-long-tieng-bich-ngoc-108491420.htm) – đổi giọng theo lứa tuổi, diễn xuất cảm xúc bằng giọng nói.
13. [Kim Xuân – HTV, diễn viên cần làm nhiều hơn việc thuộc lòng kịch bản](https://htv.vn/nsnd-kim-xuan-dien-vien-can-lam-nhieu-hon-viec-thuoc-long-kich-ban-222129791.htm) – xây dựng vai từ phân tích tâm lý và biến hóa nhân vật.
14. [Hoàng Phủ Ngọc Tường – VnExpress, nhà văn của tâm tình xứ Huế](https://vnexpress.net/hoang-phu-ngoc-tuong-nha-van-cua-tam-tinh-xu-hue-4634094.html) – nền tảng văn chương, tri thức và gắn bó với Huế; không phải tài liệu đo âm sắc giọng nói.
15. [Tôn Nữ Hỷ Khương – Thanh Niên, tiểu sử và gia đình thơ văn](https://thanhnien.vn/nha-tho-ton-nu-hy-khuong-cua-con-gap-nhau-lam-trong-benh-185989192.htm) và [Thể thao & Văn hóa, tuyển tập thơ](https://thethaovanhoa.vn/tuyen-tap-tho-ton-nu-hy-khuong-chi-co-tinh-thuong-de-lai-doi-20130804120242284.htm) – nền tảng thơ ca, văn hóa Huế; không xác nhận các thông số âm học của giọng nói.
16. [Nguyễn Ngọc Ngạn – BBC News Tiếng Việt](https://www.bbc.com/vietnamese/articles/cly4m22wlweo) – quê Sơn Tây, di cư vào Nam năm 1954; dùng để hiệu chỉnh cách gọi “giọng Hà Nội xưa”.
17. [Nguyễn Ngọc Ngạn – Kỷ niệm sân khấu](https://gocnhosantruong.com/index.php?id=4631%3Aky-niem-san-khau-cua-nguyen-ngoc-ngan&option=com_k2&view=item) – mô tả giọng kể trầm ấm, tính hài hước và khả năng thay đổi cách trò chuyện theo đối tượng.
18. [Kim Tiến – VTV, nhớ về giọng đọc và kỹ thuật lấy hơi](https://vtv.vn/truyen-hinh/nsut-kim-tien-nho-ve-ky-niem-tung-bi-khan-gia-che-giong-doc-nhu-het-hoi-20200824094042951.htm), [Tiền Phong, 50 năm VTV: từ thủ công tới 4.0](https://tienphong.vn/50-nam-vtv-tu-thu-cong-toi-40-post1272704.tpo) và [VTV, gặp lại giọng đọc vàng](https://vtv.vn/gap-lai-nsut-kim-tien-giong-doc-vang-cua-truyen-hinh-viet-nam-100250904175639405.htm) – chất giọng truyền cảm, kinh nghiệm phát thanh và điều chỉnh hơi thở.

---

**Ghi chú về độ tin cậy:** Các mô tả giọng nền là đặc tả sáng tạo để TTS thực hiện, không phải kết quả phân tích âm học từ bản ghi âm chuẩn của từng cá nhân. Các voice pick là giả thuyết để A/B test; chỉ nên chốt sau khi nghe audio tiếng Việt thực tế. Những chi tiết chưa có chứng cứ như độ vang mũi đặc trưng, âm vực baritone-tenor, kỹ thuật lấy hơi cụ thể hoặc thói quen cười riêng đã được loại bỏ hoặc chuyển thành tùy chọn kiểm thử.
