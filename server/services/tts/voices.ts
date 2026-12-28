import type {
  VoiceDeliveryMode,
  VoiceRegion,
} from '../../../shared/voiceProfiles.ts';
import type { RhythmProfile } from './rhythm.ts';

export type { VoiceDeliveryMode, VoiceRegion };

export type PrebuiltTtsVoiceName =
  | 'Puck'
  | 'Zubenelgenubi'
  | 'Algenib'
  | 'Sadachbia'
  | 'Fenrir'
  | 'Orus'
  | 'Alnilam'
  | 'Aoede'
  | 'Leda'
  | 'Gacrux'
  | 'Sulafat'
  | 'Enceladus'
  | 'Charon'
  | 'Achernar'
  | 'Vindemiatrix'
  | 'Sadaltager'
  | 'Rasalgethi'
  | 'Kore'
  | 'Zephyr'
  | 'Callirrhoe'
  | 'Autonoe'
  | 'Iapetus'
  | 'Umbriel'
  | 'Algieba'
  | 'Despina'
  | 'Erinome'
  | 'Laomedeia'
  | 'Schedar'
  | 'Pulcherrima'
  | 'Achird';

export interface VoiceAlternateDeliveryStyle {
  id: 'alternate';
  label: string;
  stylePrompt: string;
}

export interface TtsVoicePreset {
  id: string;
  label: string;
  description: string;
  region: VoiceRegion;
  prebuiltVoice: PrebuiltTtsVoiceName;
  suggestedVoices: readonly PrebuiltTtsVoiceName[];
  pitchTimbre: string;
  cadenceControlVi: string;
  inlineTagGuideVi: string;
  allowExpressiveTags: boolean;
  evidenceNoteVi: string;
  verificationLabel: 'CHƯA NGHE';
  styleVersion: string;
  /** Layer 1: Fixed vocal identity, regional dialect (vi-VN), age, gender & timbre. */
  voiceDesignPrompt: string;
  /** Layer 2: Concise single-task acting & prosody directive for speechMetadata.style. */
  deliveryStylePrompt: string;
  /** Nhãn hiển thị cho chế độ mặc định khi có phong cách kép */
  defaultModeLabel?: string;
  /** Optional contextual mode (e.g. suspense, stern control, internal monologue, conversational). */
  alternateDeliveryStyle?: VoiceAlternateDeliveryStyle;
  /** Combined prompt summary for backward compatibility. */
  stylePrompt: string;
}

export const PREBUILT_TTS_VOICES: readonly PrebuiltTtsVoiceName[] = [
  'Puck',
  'Zubenelgenubi',
  'Algenib',
  'Sadachbia',
  'Fenrir',
  'Orus',
  'Alnilam',
  'Aoede',
  'Leda',
  'Gacrux',
  'Sulafat',
  'Enceladus',
  'Charon',
  'Achernar',
  'Vindemiatrix',
  'Sadaltager',
  'Rasalgethi',
  'Kore',
  'Zephyr',
  'Callirrhoe',
  'Autonoe',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Laomedeia',
  'Schedar',
  'Pulcherrima',
  'Achird',
] as const;

export const DEFAULT_VOICE_PRESET_ID = 'van-son';

export const SAMPLE_VOICE_TEST_TEXT =
  'Chào bạn đến với Tòa soạn Huệ Tím, tiếng nói đồng hành cùng các đơn vị Hướng đạo Việt Nam. Hôm nay trời dịu nắng, cả Đội cùng nhau dựng lều và ôn lại lời hứa dưới cờ.';

export const VOICE_STYLE_VERSION = 'p10-v3';

interface VoicePresetInput
  extends Omit<TtsVoicePreset, 'stylePrompt' | 'styleVersion' | 'verificationLabel'> {}

function defineVoicePreset(input: VoicePresetInput): TtsVoicePreset {
  return {
    ...input,
    verificationLabel: 'CHƯA NGHE',
    styleVersion: VOICE_STYLE_VERSION,
    stylePrompt: `${input.voiceDesignPrompt} ${input.deliveryStylePrompt}`,
  };
}

export const TTS_VOICE_PRESETS: readonly TtsVoicePreset[] = [
  defineVoicePreset({
    id: 'van-son',
    label: 'Vân Sơn',
    description:
      'Người kể chuyện hài miền Nam, tự nhiên và tung hứng; nhịp nói thân mật, hóm hỉnh, giữ khoảng lặng gọn trước câu gây cười.',
    region: 'Sài Gòn',
    prebuiltVoice: 'Zubenelgenubi',
    suggestedVoices: ['Zubenelgenubi', 'Puck'],
    pitchTimbre: 'Nam trưởng thành trung bình, âm sắc ấm nhẹ tự nhiên, nhả chữ linh hoạt',
    cadenceControlVi:
      'Tung hứng đời thường nhịp thoải mái; ngắt nhẹ trước punchline để đặt ý hài; không cố kéo giọng mũi hay tự thêm tiếng cười.',
    inlineTagGuideVi:
      'Hợp <chuckle>, <snicker> tối đa 1 lần khi lời thoại thật sự có tiếng cười; không tự rải tiếng cười hay thẻ nối vào mọi câu.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: giữ nhịp kể thân mật, hóm hỉnh nhẹ; bỏ chi tiết chưa kiểm chứng (giọng mũi rặc, "A hôi ba ba", cười khà khà).',
    voiceDesignPrompt:
      'A mature adult Southern Vietnamese male voice with a relaxed, conversational cadence, warm lightly textured resonance and natural Saigon-area pronunciation. Medium vocal register, nimble phrasing and an easy, friendly presence; avoid an exaggerated nasal tone or a caricatured accent.',
    deliveryStylePrompt:
      'Playful, witty and conversational storytelling. Use relaxed pacing, nimble phrasing and a brief, well-timed pause before punchlines; keep the humor warm and understated.',
  }),
  defineVoicePreset({
    id: 'hoai-linh',
    label: 'Hoài Linh',
    description:
      'Người kể chuyện Nam Bộ mộc mạc, gần gũi và linh hoạt cảm xúc; chuyển mượt giữa hóm hỉnh đời thường và chân tình sâu lắng.',
    region: 'Sài Gòn',
    prebuiltVoice: 'Algenib',
    suggestedVoices: ['Algenib', 'Zubenelgenubi'],
    pitchTimbre: 'Nam trưởng thành trung ấm, hơi khàn mộc nhẹ, nhấn quãng trung linh hoạt',
    cadenceControlVi:
      'Nói như đang tâm tình đời thường; nhấn từ khóa bằng đổi cao độ/tốc độ thay vì tăng âm lượng; tách part đổi style khi chuyển hài sang xúc động.',
    inlineTagGuideVi:
      'Hợp <chuckle> hoặc <sigh> khi nội dung thật sự có tiếng cười/thở dài; tránh khóc nức nở cường điệu hay viết sai dấu để ép phương ngữ.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: Algenib (Gravelly) cần nghe mẫu tránh khàn quá mức, dự phòng Zubenelgenubi; bỏ giả định mặc định giọng luôn cao vút.',
    voiceDesignPrompt:
      'A mature adult male voice speaking natural Southern Vietnamese, warm and earthy with a lightly grainy texture and flexible mid-range inflection. The pronunciation should feel colloquial and approachable, with clear words and no exaggerated regional mannerisms.',
    deliveryStylePrompt:
      'Natural, heartfelt and folksy storytelling. Move smoothly between gentle comedic timing and sincere emotion, with conversational phrasing and restrained expressive pitch changes.',
  }),
  defineVoicePreset({
    id: 'thanh-loc',
    label: 'Thành Lộc',
    description:
      'Giọng diễn viên sân khấu miền Nam, biến hóa và rõ chữ; mỗi câu có mục đích diễn xuất rõ ràng nhưng vẫn kiểm soát cường độ tự nhiên.',
    region: 'Sài Gòn',
    prebuiltVoice: 'Sadachbia',
    suggestedVoices: ['Sadachbia', 'Algieba', 'Fenrir'],
    pitchTimbre: 'Nam trưởng thành vang sáng, đài từ sắc nét, biên độ biểu cảm rộng có kiểm soát',
    cadenceControlVi:
      'Tạo tương phản bằng nhịp, độ nhấn và độ vang theo ý đồ câu thoại; ngắt ngắn trước câu bước ngoặt; tránh gào hoặc diễn kịch ở mọi câu.',
    inlineTagGuideVi:
      'Hợp <cackle>, <snicker>, <whispers> hoặc <long pause> đúng tình huống nhân vật; tránh nhấn quá nhiều từ hay kéo dài âm tiết tùy tiện.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: bỏ thuật ngữ sinh lý "Baritone-Tenor / lấy hơi bụng" chuyển sang chỉ đạo âm thanh đầu ra; Fenrir chỉ thử cho cao trào.',
    defaultModeLabel: 'Diễn xuất sân khấu (mặc định)',
    alternateDeliveryStyle: {
      id: 'alternate',
      label: 'Độc thoại nội tâm / Lắng đọng',
      stylePrompt:
        'Intimate, poignant and restrained theatrical soliloquy; quiet emotional depth with deliberate pauses and crisp, soft diction.',
    },
    voiceDesignPrompt:
      'A mature adult male voice speaking clear Southern Vietnamese, resonant and polished, with crisp diction, agile articulation and a broad but controlled expressive range. Give each phrase a distinct dramatic intention while keeping the delivery intelligible and natural.',
    deliveryStylePrompt:
      'Expressive stage-style narration with precise diction and controlled dramatic contrast. Shape phrases clearly, vary pace and inflection with the character\'s intention, and avoid constant high intensity.',
  }),
  defineVoicePreset({
    id: 'dat-phi',
    label: 'Đạt Phi',
    description:
      'Giọng lồng tiếng nam trầm ấm, chắc và thuyết phục; nhịp vừa phải, kết câu gọn rõ, phù hợp chuyên đề, phóng sự và kể chuyện lịch sử.',
    region: 'Sài Gòn',
    prebuiltVoice: 'Orus',
    suggestedVoices: ['Orus', 'Charon', 'Alnilam'],
    pitchTimbre: 'Nam trung trầm phòng thu (Low-Medium), vang ấm tự nhiên, phụ âm chắc gọn',
    cadenceControlVi:
      'Giữ âm lượng và nhịp ổn định; nhấn từ khóa thay vì cả câu, kết câu gọn không hụt hơi; tránh đọc kiểu trailer hoặc gằn giọng.',
    inlineTagGuideVi:
      'Hợp <breath>, <exhales>, <short pause> khi cần tạo hiện diện người kể; tránh <giggle> và không thêm <grunt> vào lời kể thông thường.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: giữ âm thanh studio chắc gọn không ép bass/gravel giả; ưu tiên Orus, đối chiếu Charon và Alnilam qua sample.',
    defaultModeLabel: 'Kể chuyện trầm ấm (mặc định)',
    alternateDeliveryStyle: {
      id: 'alternate',
      label: 'Hào hùng / Uy quyền',
      stylePrompt:
        'Commanding, resolute and poised narrative delivery; grounded vocal authority with decisive emphasis and no artificial booming or forced gravel.',
    },
    voiceDesignPrompt:
      'A mature adult Southern Vietnamese male voice in a low-medium register, with full warm resonance, stable projection and precise consonants. The sound should be studio-ready and grounded, with clear phrase endings and no artificial bass or forced gravel.',
    deliveryStylePrompt:
      'Steady, warm and confident narration. Use measured pacing, firm phrase endings and precise emphasis on key words; sound persuasive and emotionally present without booming.',
  }),
  defineVoicePreset({
    id: 'bich-ngoc',
    label: 'Bích Ngọc',
    description:
      'Giọng nữ lồng tiếng miền Nam sáng rõ, giàu khả năng hóa thân; linh hoạt đổi sắc thái cảm xúc theo diễn biến câu chuyện.',
    region: 'Sài Gòn',
    prebuiltVoice: 'Erinome',
    suggestedVoices: ['Erinome', 'Aoede', 'Leda'],
    pitchTimbre: 'Nữ trung cao sáng rõ (Bright Medium-Upper), phát âm sạch, nhả chữ nhanh nhẹn',
    cadenceControlVi:
      'Ưu tiên khả năng chuyển sắc thái khi kịch bản yêu cầu (vui–buồn, trìu mến–quyết liệt); khi đổi cảm xúc mạnh hệ thống tự tách part đổi style.',
    inlineTagGuideVi:
      'Hợp <gasp>, <sob>, <whimper>, <tsk> hoặc <laugh> đúng vị trí; không xếp liên tục nhiều thẻ thành chuỗi hiệu ứng.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: đổi voice pick ưu tiên sang Erinome (Clear), Aoede dự phòng, Leda chỉ cho vai trẻ hơn; tránh giọng cao lanh lảnh liên tục.',
    defaultModeLabel: 'Lồng tiếng biểu cảm (mặc định)',
    alternateDeliveryStyle: {
      id: 'alternate',
      label: 'Thuyết minh HTV / Sắc sảo',
      stylePrompt:
        'Sharp, crisp and articulate documentary voice-over; lively intelligence, poised pacing and crystal-clear projection.',
    },
    voiceDesignPrompt:
      'An adult female voice speaking clear Southern Vietnamese, with a bright medium-to-upper register, clean resonance, precise consonants and agile phrasing. The voice should be capable of expressive character acting while remaining natural, warm and clearly intelligible.',
    deliveryStylePrompt:
      'Expressive dubbing performance with clear articulation and agile phrasing. Let emotion shape the pace and inflection naturally; shift emotional color only when the text calls for it.',
  }),
  defineVoicePreset({
    id: 'kim-xuan',
    label: 'Kim Xuân',
    description:
      'Giọng nữ trưởng thành miền Nam ấm áp, từng trải và điềm đạm; vừa sâu lắng bao dung vừa có thể nghiêm nghị, sắc bén đầy kiểm soát.',
    region: 'Sài Gòn',
    prebuiltVoice: 'Gacrux',
    suggestedVoices: ['Gacrux', 'Sulafat'],
    pitchTimbre: 'Nữ trưởng thành trung trầm ấm (Mature Mid-Low), độ vang tròn dịu và điềm tĩnh',
    cadenceControlVi:
      'Tự sự dùng nhịp vừa phải, mềm mại không ủy mị; chế độ nghiêm nghị chuyển câu gọn, nhấn rõ nhờ kiểm soát nhịp — KHÔNG gằn giọng.',
    inlineTagGuideVi:
      'Hợp <sigh>, <short pause>, <whispers> hoặc <tsk> khi kịch bản có lý do; tránh trẻ hóa giọng hoặc đọc quá chậm, quá xúc động.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: loại bỏ chỉ dẫn "gằn giọng / growl"; sự lạnh lùng hay uy nghiêm đến từ cách đặt câu và kiểm soát nhịp.',
    defaultModeLabel: 'Ấm áp từng trải (mặc định)',
    alternateDeliveryStyle: {
      id: 'alternate',
      label: 'Nghiêm nghị / Điềm tĩnh sắc bén',
      stylePrompt:
        'Cool, firm and controlled, with deliberate pacing and sharper emphasis; do not growl or raise the volume unnecessarily.',
    },
    voiceDesignPrompt:
      'A mature adult Southern Vietnamese female voice with a warm mid-low register, rounded resonance and composed, clear articulation. The presence should feel experienced, empathetic and dignified, while retaining the ability to sound firm and emotionally complex.',
    deliveryStylePrompt:
      'Warm, composed and empathetic. Speak at a measured pace with rounded phrasing and restrained emotional depth; remain intimate and reassuring without becoming sentimental.',
  }),
  defineVoicePreset({
    id: 'hoang-phu-ngoc-tuong',
    label: 'Hoàng Phủ Ngọc Tường',
    description:
      'Giọng đọc tùy bút Huế trầm tư, khoan thai và giàu chất văn; giữ tone chiêm nghiệm trí tuệ thay vì u buồn.',
    region: 'Huế',
    prebuiltVoice: 'Charon',
    suggestedVoices: ['Charon', 'Enceladus'],
    pitchTimbre: 'Nam lớn tuổi trung trầm xứ Huế, ấm dịu tự nhiên, rõ chữ, không nhiều hơi giả',
    cadenceControlVi:
      'Đọc theo mạch suy tưởng, để khoảng nghỉ giữa các ý và ranh giới đoạn; tránh tách mọi câu thành thơ hoặc cố tạo giọng buồn.',
    inlineTagGuideVi:
      'Hợp <long pause>, <short pause> và rất hạn chế <sigh> khi có nỗi niềm; tuyệt đối tránh <laugh>, <chuckle>, <cackle>, <shout>.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: đổi ưu tiên sang Charon (rõ chữ hơn Enceladus dễ nhiều hơi); là phong cách đọc lấy cảm hứng văn chương, không phải bản sao âm sắc.',
    voiceDesignPrompt:
      'An older adult male voice speaking Vietnamese with a gentle Huế/Central Vietnamese accent, warm low-medium resonance and clear articulation. Use an unhurried literary cadence, thoughtful phrasing and restrained emotional color, with no exaggerated breathiness or regional caricature.',
    deliveryStylePrompt:
      'Slow, reflective literary narration. Leave thoughtful pauses between ideas and use gentle, natural Central Vietnamese inflection; keep the tone contemplative rather than mournful.',
  }),
  defineVoicePreset({
    id: 'ton-nu-hy-khuong',
    label: 'Tôn Nữ Hỷ Khương',
    description:
      'Giọng nữ Huế thanh nhã, êm dịu; đọc thơ khoan thai giữ độ thoáng tự nhiên không ngâm hát, hoặc trò chuyện ấm áp thân tình.',
    region: 'Huế',
    prebuiltVoice: 'Vindemiatrix',
    suggestedVoices: ['Vindemiatrix', 'Achernar'],
    pitchTimbre: 'Nữ lớn tuổi trung trầm thanh nhã (Soft Mid-Low), âm sắc Huế dịu nhẹ, rõ chữ',
    cadenceControlVi:
      'Đọc thơ ngắt theo ý và nhịp câu thơ không biến thành ca hát; khi chọn chế độ Trò chuyện chuyển về nhịp nói tự nhiên, ấm áp.',
    inlineTagGuideVi:
      'Hợp <short pause>, <long pause> cuối câu thơ, <whispers> hoặc <chuckle> rất nhẹ khi thật sự vui; tránh cười lớn hay giọng gắt.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: đổi ưu tiên sang Vindemiatrix (Gentle) thay Achernar; thêm chế độ kép Đọc thơ ↔ Trò chuyện; bỏ suy diễn âm sắc theo xuất thân.',
    defaultModeLabel: 'Đọc thơ khoan thai (mặc định)',
    alternateDeliveryStyle: {
      id: 'alternate',
      label: 'Trò chuyện ấm áp',
      stylePrompt:
        'Warm, intimate and gently affectionate, with soft clarity and a relaxed conversational pace.',
    },
    voiceDesignPrompt:
      'An older adult female voice speaking Vietnamese with a subtle, gentle Huế accent, soft mid-low resonance and delicate but clear articulation. The voice should feel graceful and composed, with measured poetic phrasing and a natural spoken-recitation quality.',
    deliveryStylePrompt:
      'Gentle, poetic spoken recitation. Use unhurried phrasing and soft, graceful line endings; let each verse breathe without singing or stretching every syllable.',
  }),
  defineVoicePreset({
    id: 'nguyen-ngoc-ngan',
    label: 'Nguyễn Ngọc Ngạn',
    description:
      'Giọng kể chuyện Bắc Bộ / giọng Bắc xưa điềm đạm, sắc sảo và hóm hỉnh tiết chế; tạo điểm nhấn bằng nhịp ngắt nghỉ có duyên.',
    region: 'Miền Bắc',
    prebuiltVoice: 'Sadaltager',
    suggestedVoices: ['Sadaltager', 'Rasalgethi'],
    pitchTimbre: 'Nam lớn tuổi trung trầm Bắc Bộ (Classic Northern), tròn nét và đĩnh đạc',
    cadenceControlVi:
      'Kể chuyện có duyên nhưng không tự cười sau câu hài; chế độ hồi hộp giữ tiết chế và kiểm soát nhịp, không thì thầm suốt đoạn.',
    inlineTagGuideVi:
      'Hợp <short pause>, <long pause> trước chi tiết bất ngờ; chế độ dẫn chuyện bỏ <laugh>/<chuckle>; chỉ đọc "Thưa quý vị" nếu có trong transcript.',
    allowExpressiveTags: true,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: định danh chính xác giọng Bắc Bộ / giọng Bắc xưa (gốc Sơn Tây, vào Nam 1954), không khẳng định giọng Hà Nội bản địa.',
    defaultModeLabel: 'Dẫn chuyện điềm đạm (mặc định)',
    alternateDeliveryStyle: {
      id: 'alternate',
      label: 'Truyện hồi hộp / Lửa trại',
      stylePrompt:
        'Hushed, suspenseful and controlled, with deliberate pauses and restrained emphasis; avoid theatrical whispering throughout.',
    },
    voiceDesignPrompt:
      'A mature-to-older adult male voice speaking Vietnamese with a classic Northern Vietnamese accent and a cultivated, old-fashioned cadence. Use a warm low-medium resonance, crisp diction, poised phrasing and understated conversational authority.',
    deliveryStylePrompt:
      'Poised, engaging storytelling with understated dry humor. Keep the pace measured, articulate cleanly, and create emphasis through timing and pauses rather than exaggerated vocal effects.',
  }),
  defineVoicePreset({
    id: 'kim-tien',
    label: 'Kim Tiến',
    description:
      'Giọng nữ phát thanh miền Bắc chuẩn mực, ấm áp và truyền cảm; lấy hơi tự nhiên không gắt, nhịp đều nhưng có hồn câu nói.',
    region: 'Miền Bắc',
    prebuiltVoice: 'Sulafat',
    suggestedVoices: ['Sulafat', 'Kore', 'Erinome'],
    pitchTimbre: 'Nữ trưởng thành trung sáng chuẩn phát thanh miền Bắc (Warm Bright-Medium)',
    cadenceControlVi:
      'Giữ nhịp phát thanh ổn định nhưng không đọc phẳng đơn điệu; nhấn từ khóa vừa đủ, lấy hơi tự nhiên không tạo tiếng hít gắt.',
    inlineTagGuideVi:
      'Tự động lọc bỏ thẻ hơi thở gắt (<heavy breath>, <gasp>, <sigh>) và cười cợt; giữ <short pause>/<long pause> để phân tách ý.',
    allowExpressiveTags: false,
    evidenceNoteVi:
      'Bản thẩm định 04/12/2026: ưu tiên Sulafat (Warm), Kore (Firm) dự phòng; tránh tiếng lấy hơi gắt khiến giọng khô cứng, không ép phi tự nhiên.',
    voiceDesignPrompt:
      'A mature adult female voice speaking standard Northern Vietnamese, with a warm bright-medium register, clear resonance and precise tonal articulation. The delivery should sound polished and broadcast-ready, measured and dignified, yet warm and approachable.',
    deliveryStylePrompt:
      'Clear, warm and disciplined broadcast delivery. Use steady pacing, accurate standard Northern Vietnamese articulation, natural sentence melody and calm emphasis; sound professional but humane, never flat.',
  }),
] as const;

export function isValidPrebuiltVoice(value: unknown): value is PrebuiltTtsVoiceName {
  return (
    typeof value === 'string' &&
    (PREBUILT_TTS_VOICES as readonly string[]).includes(value.trim())
  );
}

export function resolveVoicePreset(
  voicePresetId?: string,
  voiceOverrides?: Readonly<Record<string, unknown>>
): TtsVoicePreset & { voiceName: PrebuiltTtsVoiceName } {
  const clean = (voicePresetId ?? '').trim();
  const base =
    TTS_VOICE_PRESETS.find((v) => v.id === clean) ?? TTS_VOICE_PRESETS[0];

  const candidateOverride = voiceOverrides?.[base.id];
  const resolvedVoiceName = isValidPrebuiltVoice(candidateOverride)
    ? (candidateOverride.trim() as PrebuiltTtsVoiceName)
    : base.prebuiltVoice;

  return {
    ...base,
    prebuiltVoice: resolvedVoiceName,
    voiceName: resolvedVoiceName,
  };
}

export function resolveVoiceDeliveryMode(
  voice: Pick<TtsVoicePreset, 'alternateDeliveryStyle'>,
  requestedMode?: unknown
): VoiceDeliveryMode {
  if (requestedMode === 'alternate' && voice.alternateDeliveryStyle) {
    return 'alternate';
  }
  return 'default';
}

export interface BuildStylePromptOptions {
  /** Omit layer-1 identity phrasing when using a stored Voice Design ID (`voice_...`). */
  omitVoiceIdentity?: boolean;
  /** Optional concise emotional-shift directive for multi-part dramatic transitions. */
  emotionCue?: string;
}

function isRhythmCompatibleWithVoice(
  voiceId: string | undefined,
  rhythmId: string | undefined,
  voiceMode: VoiceDeliveryMode
): boolean {
  if (!rhythmId) {
    return false;
  }
  // Rule 8 (10_Voices_e860dffd.md): Avoid conflicting pace/energy directives
  if (voiceId === 'hoang-phu-ngoc-tuong') {
    // Contemplative Hue essay voice clashes with brisk/lively cues
    return rhythmId === 'am-va-cham';
  }
  if (voiceId === 'ton-nu-hy-khuong' && voiceMode === 'default') {
    // Unhurried poetic recitation clashes with brisk cues
    return rhythmId !== 'nhanh-gon';
  }
  if (voiceId === 'nguyen-ngoc-ngan' && voiceMode === 'alternate') {
    // Hushed suspense clashes with brisk/lively cues
    return rhythmId !== 'nhanh-gon' && rhythmId !== 'song-dong';
  }
  if (voiceId === 'kim-tien') {
    // Broadcast news anchor avoids lively theatrical swings
    return rhythmId !== 'song-dong';
  }
  return true;
}

export function buildCombinedTtsStylePrompt(
  voice: Pick<
    TtsVoicePreset,
    | 'voiceDesignPrompt'
    | 'deliveryStylePrompt'
    | 'alternateDeliveryStyle'
  > & { id?: string },
  rhythm?: Pick<RhythmProfile, 'styleCue'> & { id?: string },
  voiceMode: VoiceDeliveryMode = 'default',
  options: BuildStylePromptOptions = {}
): string {
  const activeDelivery =
    voiceMode === 'alternate' && voice.alternateDeliveryStyle
      ? voice.alternateDeliveryStyle.stylePrompt
      : voice.deliveryStylePrompt;

  const includeRhythm =
    Boolean(rhythm?.styleCue) &&
    isRhythmCompatibleWithVoice(voice.id, rhythm?.id, voiceMode);

  const layers = [
    options.omitVoiceIdentity ? '' : voice.voiceDesignPrompt,
    activeDelivery,
    options.emotionCue ? `Shift for this segment: ${options.emotionCue}` : '',
    includeRhythm && rhythm?.styleCue ? `Genre pacing: ${rhythm.styleCue}` : '',
  ].filter(Boolean);

  return layers.join(' ');
}
