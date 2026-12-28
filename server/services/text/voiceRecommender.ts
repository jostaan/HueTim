import { Type, type Schema } from '@google/genai';
import {
  parseDialogueScript,
  type ScriptDialogueAnalysis,
} from '../../../shared/scriptDialogue.ts';
import { normalizeForSearch, normalizeNfc } from '../../../shared/vi.ts';
import {
  VALID_VOICE_PRESET_IDS,
  VOICE_CATALOG_SUMMARIES,
  getVoiceSummaryById,
  type VoiceDeliveryMode,
} from '../../../shared/voiceProfiles.ts';
import { GENRES } from '../../data/genres.ts';
import { STYLES } from '../../data/styles.ts';

export interface ValidatedRecommendVoiceInput {
  title: string;
  genreId: string;
  styleId: string;
  text: string;
}

export interface CastVoiceRecommendationItem {
  speaker: string;
  voicePresetId: string;
  voiceLabel: string;
  voiceMode: VoiceDeliveryMode;
  voiceModeLabel: string | null;
  reasonVi: string;
}

export interface ValidatedRecommendVoiceOutput {
  recommendedVoiceId: string;
  recommendedVoiceLabel: string;
  recommendedVoiceMode: VoiceDeliveryMode;
  recommendedVoiceModeLabel: string | null;
  reasonVi: string;
  isMultiSpeaker: boolean;
  castRecommendations: CastVoiceRecommendationItem[];
}

const VALID_VOICE_SET = new Set(VALID_VOICE_PRESET_IDS);

export const RECOMMEND_VOICE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    recommendedVoiceId: {
      type: Type.STRING,
      enum: [...VALID_VOICE_PRESET_IDS],
      description: 'Mã giọng đọc chính tối ưu nhất trong 10 giọng vùng miền',
    },
    recommendedVoiceMode: {
      type: Type.STRING,
      enum: ['default', 'alternate'],
      description:
        'Chế độ diễn xuất cho giọng chính: default (mặc định) hoặc alternate (chỉ dùng nếu giọng đó có phong cách kép)',
    },
    reasonVi: {
      type: Type.STRING,
      description:
        'Lý do đề xuất giọng chính bằng tiếng Việt tự nhiên, ngắn gọn 1-2 câu (tối đa 280 ký tự)',
    },
    castRecommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: {
            type: Type.STRING,
            description: 'Tên nhân vật đúng như danh sách nhân vật đã nhận diện',
          },
          voicePresetId: {
            type: Type.STRING,
            enum: [...VALID_VOICE_PRESET_IDS],
            description: 'Mã giọng đọc tối ưu cho nhân vật này',
          },
          voiceMode: {
            type: Type.STRING,
            enum: ['default', 'alternate'],
            description: 'Chế độ diễn xuất cho nhân vật này',
          },
          reasonVi: {
            type: Type.STRING,
            description: 'Lý do chọn giọng cho nhân vật (tiếng Việt 1 câu ngắn, tối đa 180 ký tự)',
          },
        },
        required: ['speaker', 'voicePresetId', 'voiceMode', 'reasonVi'],
      },
      description:
        'Danh sách gợi ý phân vai cho từng nhân vật nếu kịch bản có đối thoại hoặc vai rõ ràng; nếu là bài đơn thoại thuần túy thì trả mảng rỗng []',
    },
  },
  required: [
    'recommendedVoiceId',
    'recommendedVoiceMode',
    'reasonVi',
    'castRecommendations',
  ],
};

function buildVoiceCatalogPromptBlock(): string {
  return VOICE_CATALOG_SUMMARIES.map((v) => {
    const modes = v.alternateModeLabel
      ? `Chế độ: default="${v.defaultModeLabel ?? 'Mặc định'}" | alternate="${v.alternateModeLabel}"`
      : 'Chế độ: chỉ có "default"';
    return `- ${v.id} (${v.label} · ${v.region} · ${v.gender === 'male' ? 'Nam' : 'Nữ'}): ${v.summaryVi} Hợp nhất với: ${v.bestForVi} [${modes}]`;
  }).join('\n');
}

export const RECOMMEND_VOICE_SYSTEM_INSTRUCTION = [
  'Bạn là đạo diễn âm thanh của "Tòa soạn HUỆ TÍM" (Hướng đạo Việt Nam).',
  'Nhiệm vụ: phân tích nội dung bản thảo/kịch bản kết hợp với thể loại, giọng điệu và đặc tả 10 giọng đọc để khuyến nghị PHƯƠNG ÁN GIỌNG ĐỌC TỐI ƯU nhất cho người dùng tự quyết định áp dụng.',
  'NGUYÊN TẮC BẮT BUỘC:',
  '1. Chỉ chọn mã giọng hợp lệ trong 10 giọng dưới đây; không tự bịa mã mới.',
  '2. Chỉ chọn recommendedVoiceMode / voiceMode = "alternate" khi giọng tương ứng thực sự có chế độ alternate trong danh sách; các giọng còn lại bắt buộc dùng "default".',
  '3. Với tin tức, thông báo, văn bản hành chánh hoặc diễn văn trang nghiêm cần độ chuẩn mực cao: ưu tiên kim-tien hoặc dat-phi.',
  '4. Với tùy bút, tản văn, thơ hoặc bài chiêm nghiệm sâu lắng: ưu tiên hoang-phu-ngoc-tuong hoặc ton-nu-hy-khuong.',
  '5. Với chuyện kể hài hước, sinh hoạt lửa trại thân tình hoặc hội thoại nhiều nhân vật: chọn cặp giọng nam/nữ bổ trợ sắc thái tự nhiên và tránh gán trùng 1 giọng cho 2 nhân vật đối đáp chính.',
  '6. Toàn bộ lời giải thích (reasonVi) viết bằng tiếng Việt chuẩn NFC, súc tích, không bịa chi tiết ngoài văn bản.',
  `DANH SÁCH 10 GIỌNG ĐỌC HỢP LỆ:\n${buildVoiceCatalogPromptBlock()}`,
].join('\n\n');

function cleanSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return normalizeNfc(value).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function validateRecommendVoiceInput(
  rawBody: unknown
): { ok: true; data: ValidatedRecommendVoiceInput } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' };
  }

  const body = rawBody as Record<string, unknown>;
  const text = typeof body.text === 'string' ? normalizeNfc(body.text).trim() : '';
  if (!text) {
    return {
      ok: false,
      error: 'Chưa có nội dung bản thảo hoặc kịch bản để AI phân tích giọng đọc.',
    };
  }
  if (text.length > 60_000) {
    return {
      ok: false,
      error: 'Nội dung bản thảo quá dài (tối đa 60.000 ký tự).',
    };
  }

  const title = cleanSingleLine(body.title, 300);
  const rawGenreId = cleanSingleLine(body.genreId, 80);
  const rawStyleId = cleanSingleLine(body.styleId, 80);

  const genreId = GENRES.some((g) => g.id === rawGenreId) ? rawGenreId : 'bc1-tin';
  const styleId = STYLES.some((s) => s.id === rawStyleId) ? rawStyleId : 'g1';

  return {
    ok: true,
    data: {
      title,
      genreId,
      styleId,
      text,
    },
  };
}

function buildTextExcerpt(text: string, maxChars = 3500): string {
  if (text.length <= maxChars) {
    return text;
  }
  const headLen = Math.floor(maxChars * 0.65);
  const tailLen = maxChars - headLen - 20;
  return `${text.slice(0, headLen).trimEnd()}\n\n[...lược đoạn giữa...]\n\n${text
    .slice(text.length - tailLen)
    .trimStart()}`;
}

export function analyzeSpeakersForRecommendation(text: string): ScriptDialogueAnalysis {
  return parseDialogueScript(text);
}

export function buildRecommendVoicePrompt(
  input: ValidatedRecommendVoiceInput,
  dialogue: ScriptDialogueAnalysis
): string {
  const genre = GENRES.find((g) => g.id === input.genreId);
  const style = STYLES.find((s) => s.id === input.styleId);
  const detectedSpeakers = dialogue.cast.map((c) => c.speaker);
  const hasNamedCast =
    dialogue.isMultiSpeaker ||
    (detectedSpeakers.length === 1 && detectedSpeakers[0] !== 'Người dẫn chuyện');

  const lines: string[] = [];
  if (input.title) {
    lines.push(`TIÊU ĐỀ: ${input.title}`);
  }
  if (genre) {
    lines.push(`THỂ LOẠI: ${genre.name} (${genre.id}) — ${genre.purpose}`);
  }
  if (style) {
    lines.push(`GIỌNG ĐIỆU VĂN BẢN: ${style.name} (${style.code}) — ${style.soul}`);
  }

  if (hasNamedCast) {
    lines.push(
      `NHÂN VẬT PHÁT HIỆN TRONG KỊCH BẢN (${dialogue.cast.length}):\n${dialogue.cast
        .map((c) => `- "${c.speaker}" (${c.lineCount} lượt thoại, ~${c.wordCount} từ)`)
        .join('\n')}`
    );
  } else {
    lines.push('CẤU TRÚC ĐỌC: Bài đơn thoại / lời dẫn một người đọc (castRecommendations trả về []).');
  }

  lines.push(`TRÍCH ĐOẠN NỘI DUNG CẦN CHỌN GIỌNG:\n${buildTextExcerpt(input.text)}`);
  return lines.join('\n\n');
}

function sanitizeReasonText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = normalizeNfc(value)
    .replace(/[<>{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function validateRecommendVoiceOutput(
  parsed: unknown,
  dialogue: ScriptDialogueAnalysis
):
  | { ok: true; data: ValidatedRecommendVoiceOutput }
  | { ok: false; code: string; message: string } {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      code: 'invalid_recommendation',
      message: 'Định dạng gợi ý giọng đọc từ AI không hợp lệ.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawVoiceId =
    typeof obj.recommendedVoiceId === 'string'
      ? obj.recommendedVoiceId.trim()
      : '';

  if (!VALID_VOICE_SET.has(rawVoiceId)) {
    return {
      ok: false,
      code: 'invalid_voice_id',
      message: 'AI trả về mã giọng đọc không có trong danh mục 10 giọng.',
    };
  }

  const primarySummary = getVoiceSummaryById(rawVoiceId)!;
  const primaryMode: VoiceDeliveryMode =
    obj.recommendedVoiceMode === 'alternate' && primarySummary.alternateModeLabel
      ? 'alternate'
      : 'default';
  const primaryModeLabel =
    primaryMode === 'alternate'
      ? primarySummary.alternateModeLabel ?? null
      : primarySummary.defaultModeLabel ?? null;

  const reasonVi = sanitizeReasonText(
    obj.reasonVi,
    300,
    `Giọng ${primarySummary.label} phù hợp với sắc thái và nhịp điệu của bài viết.`
  );

  const detectedSpeakers = dialogue.cast.map((c) => c.speaker);
  const speakerLookup = new Map<string, string>();
  for (const sp of detectedSpeakers) {
    speakerLookup.set(normalizeForSearch(sp), sp);
  }

  const hasNamedCast =
    dialogue.isMultiSpeaker ||
    (detectedSpeakers.length === 1 && detectedSpeakers[0] !== 'Người dẫn chuyện');

  const castRecommendations: CastVoiceRecommendationItem[] = [];
  const seenSpeakers = new Set<string>();

  if (hasNamedCast && Array.isArray(obj.castRecommendations)) {
    for (const item of obj.castRecommendations.slice(0, 12)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const rawSpeaker = cleanSingleLine(rec.speaker, 80);
      if (!rawSpeaker) continue;
      const canonicalSpeaker =
        detectedSpeakers.find((s) => s === rawSpeaker) ??
        speakerLookup.get(normalizeForSearch(rawSpeaker));
      if (!canonicalSpeaker || seenSpeakers.has(canonicalSpeaker)) continue;

      const voicePresetId =
        typeof rec.voicePresetId === 'string' ? rec.voicePresetId.trim() : '';
      if (!VALID_VOICE_SET.has(voicePresetId)) continue;

      const voiceSummary = getVoiceSummaryById(voicePresetId)!;
      const voiceMode: VoiceDeliveryMode =
        rec.voiceMode === 'alternate' && voiceSummary.alternateModeLabel
          ? 'alternate'
          : 'default';
      const voiceModeLabel =
        voiceMode === 'alternate'
          ? voiceSummary.alternateModeLabel ?? null
          : voiceSummary.defaultModeLabel ?? null;

      seenSpeakers.add(canonicalSpeaker);
      castRecommendations.push({
        speaker: canonicalSpeaker,
        voicePresetId,
        voiceLabel: voiceSummary.label,
        voiceMode,
        voiceModeLabel,
        reasonVi: sanitizeReasonText(
          rec.reasonVi,
          180,
          `Phù hợp với lời thoại của ${canonicalSpeaker}.`
        ),
      });
    }
  }

  return {
    ok: true,
    data: {
      recommendedVoiceId: primarySummary.id,
      recommendedVoiceLabel: primarySummary.label,
      recommendedVoiceMode: primaryMode,
      recommendedVoiceModeLabel: primaryModeLabel,
      reasonVi,
      isMultiSpeaker: dialogue.isMultiSpeaker,
      castRecommendations,
    },
  };
}
