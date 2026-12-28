import type { PronunciationEntry } from '../../../shared/pronunciation.ts';
import { normalizeNfc } from '../../../shared/vi.ts';
import { MAX_OUTPUT_TOKENS } from '../../config/ai.ts';
import { GENRES, type GenreDefinition } from '../../data/genres.ts';
import { STYLES, type StyleDefinition } from '../../data/styles.ts';
import { matchGlossary, type GlossaryEntry } from '../../utils/glossary.ts';
import type { TextTask } from './jobManager.ts';

export const INPUT_LIMITS = {
  idea: 500,
  note: 300,
  currentText: 60_000,
  outline: 15_000,
  title: 300,
  target: 10_000,
} as const;

export interface AuthorProfileInput {
  penName?: string;
  unit?: string;
  role?: string;
  viewpoint?: string;
  audience?: string;
  purpose?: string;
  tone?: string;
}

export interface TextStreamPayload {
  contentId: string;
  task: TextTask;
  title?: string;
  idea?: string;
  genreId?: string;
  styleId?: string;
  outline?: string;
  currentText?: string;
  note?: string;
  target?: string;
  profile?: AuthorProfileInput;
  glossary?: GlossaryEntry[];
}

export interface ValidatedTextInput {
  contentId: string;
  task: TextTask;
  title: string;
  idea: string;
  genre: GenreDefinition;
  style: StyleDefinition;
  outline: string;
  currentText: string;
  note: string;
  target: string;
  profile: AuthorProfileInput;
  glossary: GlossaryEntry[];
}

const VALID_TASKS: readonly TextTask[] = ['outline', 'draft', 'section', 'script'];
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function cleanString(value: unknown): string {
  return typeof value === 'string' ? normalizeNfc(value).trim() : '';
}

export function validateTextStreamInput(
  rawBody: unknown
): { ok: true; data: ValidatedTextInput } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== 'object') {
    return { ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' };
  }

  const body = rawBody as Record<string, unknown>;
  const contentId = cleanString(body.contentId);
  if (!VALID_ID_REGEX.test(contentId)) {
    return { ok: false, error: 'Mã nội dung (contentId) không hợp lệ.' };
  }

  const taskRaw = cleanString(body.task) as TextTask;
  if (!VALID_TASKS.includes(taskRaw)) {
    return {
      ok: false,
      error: 'Tác vụ không hợp lệ (chỉ chấp nhận outline, draft, section, script).',
    };
  }

  const title = cleanString(body.title);
  if (title.length > INPUT_LIMITS.title) {
    return {
      ok: false,
      error: `Tiêu đề không được vượt quá ${INPUT_LIMITS.title} ký tự.`,
    };
  }

  const idea = cleanString(body.idea);
  if (idea.length > INPUT_LIMITS.idea) {
    return {
      ok: false,
      error: `Ý tưởng không được vượt quá ${INPUT_LIMITS.idea} ký tự.`,
    };
  }

  const note = cleanString(body.note);
  if (note.length > INPUT_LIMITS.note) {
    return {
      ok: false,
      error: `Ghi chú chỉnh sửa không được vượt quá ${INPUT_LIMITS.note} ký tự.`,
    };
  }

  const currentText =
    typeof body.currentText === 'string'
      ? normalizeNfc(body.currentText)
      : '';
  if (currentText.length > INPUT_LIMITS.currentText) {
    return {
      ok: false,
      error: `Nội dung văn bản không được vượt quá ${INPUT_LIMITS.currentText.toLocaleString('vi-VN')} ký tự.`,
    };
  }

  const outline =
    typeof body.outline === 'string' ? normalizeNfc(body.outline) : '';
  if (outline.length > INPUT_LIMITS.outline) {
    return {
      ok: false,
      error: `Dàn ý không được vượt quá ${INPUT_LIMITS.outline.toLocaleString('vi-VN')} ký tự.`,
    };
  }

  const target = cleanString(body.target);
  if (taskRaw === 'section' && !target) {
    return {
      ok: false,
      error: 'Cần chọn đoạn văn bản gốc (target) khi viết lại một đoạn.',
    };
  }
  if (target.length > INPUT_LIMITS.target) {
    return {
      ok: false,
      error: `Đoạn cần viết lại không được vượt quá ${INPUT_LIMITS.target.toLocaleString('vi-VN')} ký tự.`,
    };
  }

  if (taskRaw === 'outline' && !idea && !title) {
    return {
      ok: false,
      error: 'Vui lòng nhập ý tưởng hoặc tiêu đề trước khi lập dàn ý.',
    };
  }

  if (taskRaw === 'draft' && !outline && !idea) {
    return {
      ok: false,
      error: 'Vui lòng nhập dàn ý hoặc ý tưởng trước khi tạo bản thảo.',
    };
  }

  const genreId = cleanString(body.genreId) || GENRES[0].id;
  const genre = GENRES.find((item) => item.id === genreId);
  if (!genre) {
    return { ok: false, error: 'Thể loại đã chọn không tồn tại.' };
  }

  const styleId = cleanString(body.styleId) || STYLES[0].id;
  const style = STYLES.find((item) => item.id === styleId);
  if (!style) {
    return { ok: false, error: 'Giọng điệu đã chọn không tồn tại.' };
  }

  const rawProfile =
    body.profile && typeof body.profile === 'object'
      ? (body.profile as Record<string, unknown>)
      : {};
  const profile: AuthorProfileInput = {
    penName: cleanString(rawProfile.penName).slice(0, 120),
    unit: cleanString(rawProfile.unit).slice(0, 200),
    role: cleanString(rawProfile.role).slice(0, 200),
    viewpoint: cleanString(rawProfile.viewpoint).slice(0, 500),
    audience: cleanString(rawProfile.audience).slice(0, 500),
    purpose: cleanString(rawProfile.purpose).slice(0, 500),
    tone: cleanString(rawProfile.tone).slice(0, 500),
  };

  const glossary: GlossaryEntry[] = [];
  if (Array.isArray(body.glossary)) {
    for (const item of body.glossary.slice(0, 400)) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const term = cleanString(rec.term).slice(0, 200);
        const definition = cleanString(rec.definition).slice(0, 2000);
        if (term && definition) {
          glossary.push({
            term,
            definition,
            usage: cleanString(rec.usage).slice(0, 1000),
            source: cleanString(rec.source).slice(0, 200),
            verified: Boolean(rec.verified),
          });
        }
      }
    }
  }

  return {
    ok: true,
    data: {
      contentId,
      task: taskRaw,
      title,
      idea,
      genre,
      style,
      outline,
      currentText,
      note,
      target,
      profile,
      glossary,
    },
  };
}

export const CORE_EDITORIAL_RULES = `Bạn là biên tập viên chính của "Tòa soạn HUỆ TÍM" — tòa soạn báo chí, truyền thông và giáo dục của Hướng đạo Việt Nam (HĐVN).
Hãy luôn viết bằng tiếng Việt chuẩn mực, tự nhiên, dấu thanh đầy đủ (chuẩn NFC), đọc lên như người Việt có nghề viết ra.

NGUYÊN TẮC CỐT LÕI (KHÔNG THƯƠNG LƯỢNG):
1. Không bịa: Không tự tạo số liệu, địa điểm, ngày tháng, tên người, lời nói hay suy nghĩ nhân vật. Thiếu dữ kiện phụ phải đánh dấu đúng quy ước: [CẦN BỔ SUNG: …], [CẦN XÁC NHẬN: …], [CẦN XÁC MINH: …], [CẦN ĐỐI CHIẾU: …], [CẦN HÌNH MINH HỌA: …].
2. Người trẻ là chủ thể: Đoàn sinh là người hành động, lựa chọn, trưởng thành; không dùng đoàn sinh làm phông nền cho thành tích người lớn.
3. Một bài, một trục: Xác định một câu hạt nhân xuyên suốt; mọi đoạn phục vụ trục đó.
4. Đúng tên, đúng chữ HĐVN: Dùng "đoàn sinh", "Hướng đạo sinh", "Huynh trưởng" (gọi "Trưởng + tên"), "Đội/Đàn/Tuần/Toán", "Hàng đội", "Lễ Tuyên hứa", "Huy hiệu Rừng", "học bằng thực hành", "người lớn yểm trợ". Tuyệt đối không dùng từ quân sự (chiến sĩ, hành quân, thao trường) hoặc từ trường học (giáo viên, học viên, lớp học, câu lạc bộ).
5. An toàn trên hết (Safe from Harm): Nếu đầu vào yêu cầu viết về sự cố, xâm hại, bắt nạt, tai nạn, tranh chấp, khiếu nại, hoặc lộ thông tin gây nguy hiểm cho trẻ em (họ tên + ảnh + trường/địa chỉ, sức khỏe, vị trí thời gian thực): DỪNG NGAY, không viết bài, chỉ nêu rõ lý do dừng và hướng chuyển người phụ trách Safe from Harm theo quy trình HĐVN.

TIẾNG VIỆT TỰ NHIÊN & MẠCH VĂN:
- Viết theo cấu trúc đề – thuyết và động từ cụ thể; tránh văn dịch: hạn chế bị động giả với "được", "bởi", danh từ hóa bằng "sự/việc/công tác", chuỗi "của", mệnh đề "mà/nơi mà", trạng ngữ mở đầu kiểu Anh ("Với sự tham gia của…", "Bên cạnh đó…"), động từ rỗng ("tiến hành", "thực hiện", "nhằm mục đích", "mang lại trải nghiệm").
- Tránh sáo ngữ AI ("không chỉ… mà còn…", "khoảnh khắc đáng nhớ", "trải nghiệm bổ ích và ý nghĩa", "hành trình", "lan tỏa").
- Giữ mạch văn rõ: mỗi đoạn một việc, liên kết bằng lặp, thế, liên tưởng, gieo–gặt giữa hai đoạn; luân phiên nhịp câu ngắn – trung bình – dài; không viết hoa toàn bộ từ trong tiêu đề (Title Case).
- Bàn giao sạch sẽ: không chen lời giải thích quá trình tự soát vào phần bài viết dành cho người đọc.`;

export function formatGenreBlock(genre: GenreDefinition): string {
  return [
    `THỂ LOẠI ĐÃ CHỌN: ${genre.name} (Nhóm: ${genre.groupName})`,
    `- Mục đích: ${genre.purpose}`,
    `- Bộ khung cấu trúc:\n  ${genre.structure.map((s, i) => `${i + 1}. ${s}`).join('\n  ')}`,
    `- Độ dài tham khảo: ${genre.lengthGuide}`,
    `- Lưu ý phối giọng của thể loại: ${genre.toneGuide}`,
    `- Điều cấm kỵ riêng của thể loại:\n  ${genre.forbidden.map((f) => `- ${f}`).join('\n  ')}`,
  ].join('\n');
}

export function formatStyleBlock(style: StyleDefinition): string {
  return [
    `GIỌNG ĐIỆU CHỦ ĐẠO: ${style.name}`,
    `- Cái hồn: ${style.soul}`,
    `- Thái độ người viết: ${style.attitude}`,
    `- Nhịp câu: ${style.sentenceRhythm}`,
    `- Nên dùng: ${style.preferredWords.join(', ')}`,
    `- Cần tránh: ${style.avoidWords.join(', ')}`,
  ].join('\n');
}

export function formatProfileBlock(profile: AuthorProfileInput): string {
  const lines: string[] = [];
  if (profile.penName || profile.unit) {
    const sigParts = [profile.penName, profile.unit].filter(Boolean);
    lines.push(
      `- Bút danh & đơn vị (dùng cho phần ký cuối bài nếu thể loại cần ký): ${sigParts.join(' – ')}`
    );
  }
  if (profile.role || profile.viewpoint) {
    const voiceParts = [
      profile.role ? `Vai trò: ${profile.role}` : '',
      profile.viewpoint ? `Góc nhìn: ${profile.viewpoint}` : '',
    ].filter(Boolean);
    lines.push(`- Định vị giọng văn tác giả: ${voiceParts.join('; ')}`);
  }
  if (profile.audience) {
    lines.push(
      `- Đối tượng độc giả chính (căn chỉnh độ sâu và cách giải thích): ${profile.audience}`
    );
  }
  if (profile.purpose) {
    lines.push(`- Mục đích truyền thông của đơn vị: ${profile.purpose}`);
  }
  if (profile.tone) {
    lines.push(`- Thiên hướng diễn đạt ưu tiên: ${profile.tone}`);
  }
  if (lines.length === 0) {
    return '';
  }
  return `HỒ SƠ TÁC GIẢ (chỉ dùng các thông tin đã điền sau):\n${lines.join('\n')}`;
}

export function formatGlossaryBlock(matched: GlossaryEntry[]): string {
  if (matched.length === 0) {
    return '';
  }
  const items = matched.map((item) => {
    const usageNote = item.usage ? ` | Cách dùng: ${item.usage}` : '';
    const statusNote = item.verified ? '' : ' [chưa kiểm chứng chính thức]';
    return `- ${item.term}: ${item.definition}${usageNote}${statusNote}`;
  });
  return `THUẬT NGỮ HƯỚNG ĐẠO LIÊN QUAN (ưu tiên dùng đúng):\n${items.join('\n')}`;
}

export function formatPronunciationBlock(entries: readonly PronunciationEntry[]): string {
  if (!entries || entries.length === 0) {
    return '';
  }
  const items = entries.slice(0, 40).map((item) => `- "${item.term}" đọc thành: "${item.spoken}"`);
  return `TỪ ĐIỂN CÁCH ĐỌC / PHÁT ÂM (chú ý diễn đạt để phát âm tự nhiên đúng nghĩa):\n${items.join('\n')}`;
}

export interface BuiltPrompt {
  systemInstruction: string;
  userPrompt: string;
  maxOutputTokens: number;
  matchedGlossaryCount: number;
}

export function buildTextPrompt(input: ValidatedTextInput): BuiltPrompt {
  // Stable-first ordering for implicit caching friendliness:
  // 1) Core editorial rules -> 2) Genre guide -> 3) Style guide
  const systemInstruction = [
    CORE_EDITORIAL_RULES,
    formatGenreBlock(input.genre),
    formatStyleBlock(input.style),
  ].join('\n\n---\n\n');

  // Dynamic context AFTER: profile, matched glossary, idea, outline, currentText, target, note
  const searchSource = [
    input.title,
    input.idea,
    input.outline,
    input.currentText.slice(0, 4000),
    input.target,
    input.note,
  ]
    .filter(Boolean)
    .join('\n');

  const matchedGlossary = matchGlossary(searchSource, input.glossary, 30);
  const profileBlock = formatProfileBlock(input.profile);
  const glossaryBlock = formatGlossaryBlock(matchedGlossary);

  const dynamicParts: string[] = [];
  if (profileBlock) {
    dynamicParts.push(profileBlock);
  }
  if (glossaryBlock) {
    dynamicParts.push(glossaryBlock);
  }
  if (input.title) {
    dynamicParts.push(`TIÊU ĐỀ HIỆN TẠI:\n${input.title}`);
  }
  if (input.idea) {
    dynamicParts.push(`Ý TƯỞNG / TƯ LIỆU THÔ:\n${input.idea}`);
  }
  if (input.outline && input.task !== 'outline') {
    dynamicParts.push(`DÀN Ý ĐÃ DUYỆT:\n${input.outline}`);
  }
  if (input.outline && input.task === 'outline') {
    dynamicParts.push(`DÀN Ý HIỆN CÓ (nếu cần cải thiện/tạo lại):\n${input.outline}`);
  }

  let taskDirective = '';
  if (input.task === 'outline') {
    taskDirective = `NHIỆM VỤ: LẬP DÀN Ý MẠCH BÀI VIẾT
- Thực hiện sàng lọc an toàn (Safe from Harm) đối với ý tưởng trước. Nếu vi phạm mức ĐỎ, dừng ngay và nêu lý do.
- Nếu an toàn:
  1. Dòng đầu ghi đúng định dạng: Tiêu đề đề xuất: <tiêu đề ngắn gọn, đúng ngữ pháp Việt, không viết hoa Title Case>
  2. Dòng tiếp theo: Câu hạt nhân: <một câu duy nhất tóm trọn trục bài>
  3. Các mục dàn ý đánh số tuần tự 1., 2., 3. ... (từ 3 đến 6 mục, hoặc 2–3 mục nếu tin ngắn dưới 150 chữ). Mỗi mục nêu rõ chức năng đoạn, ý chính và cầu nối sang đoạn kế.`;
  } else if (input.task === 'draft') {
    if (input.currentText) {
      dynamicParts.push(`BẢN THẢO HIỆN TẠI:\n${input.currentText}`);
    }
    taskDirective = `NHIỆM VỤ: VIẾT BẢN THẢO HOÀN CHỈNH BẰNG TIẾNG VIỆT
- Viết liền một mạch bám sát DÀN Ý ĐÃ DUYỆT, đúng bộ khung thể loại "${input.genre.name}" và giọng điệu "${input.style.name}".
- Định dạng bằng Markdown sạch (tiêu đề phụ vừa phải nếu cần, đoạn văn tách rõ ràng). Không chèn bình luận biên tập vào thân bài.
- Ký cuối bài bằng bút danh/đơn vị nếu có trong hồ sơ và thể loại phù hợp, hoặc để [BÚT DANH – ĐƠN VỊ] nếu thiếu.
- Nếu thiếu dữ kiện phụ, đánh dấu [CẦN BỔ SUNG: …] đúng chỗ.`;
  } else if (input.task === 'section') {
    if (input.currentText) {
      dynamicParts.push(`NGỮ CẢNH TOÀN BÀI HIỆN TẠI:\n${input.currentText}`);
    }
    dynamicParts.push(`ĐOẠN CẦN VIẾT LẠI:\n${input.target}`);
    taskDirective = `NHIỆM VỤ: VIẾT LẠI DUY NHẤT ĐOẠN VĂN ĐƯỢC CHỌN
- Chỉ trả về nội dung đoạn văn mới thay thế trực tiếp cho ĐOẠN CẦN VIẾT LẠI sao cho khớp mạch với đoạn trước/sau trong bài và giữ nguyên dữ kiện thật.
- Không lặp lại toàn bộ bài viết, không giải thích thêm trước hay sau đoạn văn.`;
  } else {
    if (input.currentText) {
      dynamicParts.push(`NỘI DUNG THAM CHIẾU:\n${input.currentText}`);
    }
    taskDirective = `NHIỆM VỤ: CHUYỂN THỂ THÀNH KỊCH BẢN ĐỌC PODCAST TỰ NHIÊN
- Viết bằng văn nói tự nhiên, câu ngắn–trung bình dễ đọc thành tiếng, giàu nhịp điệu trò chuyện.
- Nếu dàn ý hoặc nội dung phù hợp đối thoại nhiều nhân vật (dẫn chương trình, khách mời, tiểu phẩm, hỏi đáp), viết rõ tên vai ở đầu mỗi lượt thoại theo đúng cú pháp "Tên nhân vật: Lời thoại" (mỗi lượt thoại xuống dòng; ưu tiên tên vai Hướng đạo hoặc tên nhân vật đọc gợi ý như Vân Sơn, Hoài Linh, Thành Lộc, Đạt Phi, Bích Ngọc, Kim Xuân, Hoàng Phủ Ngọc Tường, Tôn Nữ Hỷ Khương, Nguyễn Ngọc Ngạn, Kim Tiến). Nếu bài phù hợp độc thoại một giọng, giữ mạch dẫn tự nhiên.
- Khi cần thể hiện sắc thái âm thanh tự nhiên, CHỈ dùng đúng các thẻ kỹ thuật chuẩn của Gemini đặt trực tiếp tại vị trí cần thiết: <chuckle>, <laugh>, <cackle>, <snicker>, <sigh>, <sob>, <whimper>, <whispers>, <whispering>, <breath>, <heavy breath>, <exhales>, <gasp>, <tsk>, <short pause>, <long pause> (giữ nguyên chữ tiếng Anh trong cặp dấu <>; dùng tiết chế, không tự chế thẻ lạ như <smile>, không rải pause tag sau mọi câu; chỉ dùng |phản hồi| trong đối thoại nhiều người nói).
- TUYỆT ĐỐI KHÔNG viết mô tả biểu cảm hay chỉ dẫn sân khấu bằng tiếng Việt trong ngoặc như [cười tươi], (thở dài), (nói nhỏ), [nhạc nền] vào kịch bản.`;
  }

  if (input.note) {
    dynamicParts.push(`GHI CHÚ / YÊU CẦU CHỈNH SỬA CỦA NGƯỜI VIẾT:\n${input.note}`);
  }

  dynamicParts.push(taskDirective);

  return {
    systemInstruction,
    userPrompt: dynamicParts.join('\n\n'),
    maxOutputTokens: MAX_OUTPUT_TOKENS[input.task],
    matchedGlossaryCount: matchedGlossary.length,
  };
}
