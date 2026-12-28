import { normalizeNfc, normalizeForSearch } from './vi.ts';

export interface DialogueTurn {
  id: string;
  speaker: string;
  cleanSpeaker: string;
  voicePresetId: string;
  voiceMode: 'default' | 'alternate';
  speechText: string;
  rawLine: string;
  vocalTags: string[];
}

export interface CastMember {
  speaker: string;
  cleanSpeaker: string;
  voicePresetId: string;
  voiceMode: 'default' | 'alternate';
  lineCount: number;
  wordCount: number;
}

export interface ScriptDialogueAnalysis {
  isMultiSpeaker: boolean;
  cast: CastMember[];
  turns: DialogueTurn[];
  unrecognizedNotes: string[];
  pureSpokenText: string;
}

export interface CastOverrideSetting {
  voicePresetId: string;
  voiceMode?: 'default' | 'alternate';
}

const CANONICAL_PRESET_ALIASES: ReadonlyArray<{
  presetId: string;
  defaultMode: 'default' | 'alternate';
  aliases: readonly string[];
  alternateKeywords?: readonly string[];
}> = [
  {
    presetId: 'van-son',
    defaultMode: 'default',
    aliases: ['van son', 'vân sơn', 'anh son', 'anh sơn', 'son', 'sơn'],
  },
  {
    presetId: 'hoai-linh',
    defaultMode: 'default',
    aliases: ['hoai linh', 'hoài linh', 'chu linh', 'chú linh', 'anh bon', 'anh bốn', 'bon', 'bốn'],
  },
  {
    presetId: 'thanh-loc',
    defaultMode: 'default',
    aliases: ['thanh loc', 'thành lộc', 'anh loc', 'anh lộc', 'cau dong', 'cậu đồng'],
    alternateKeywords: ['doc thoai', 'độc thoại', 'nghen ngao', 'nghẹn ngào', 'sau sac', 'sâu sắc'],
  },
  {
    presetId: 'dat-phi',
    defaultMode: 'default',
    aliases: ['dat phi', 'đạt phi', 'anh phi', 'hung ca', 'hùng ca', 'su viet', 'sử việt'],
    alternateKeywords: ['vo hiep', 'võ hiệp', 'uy quyen', 'uy quyền', 'tuong', 'tướng'],
  },
  {
    presetId: 'bich-ngoc',
    defaultMode: 'default',
    aliases: ['bich ngoc', 'bích ngọc', 'chi ngoc', 'chị ngọc', 'nu chinh', 'nữ chính'],
    alternateKeywords: ['thuyet minh', 'thuyết minh', 'htv', 'sac sao', 'sắc sảo'],
  },
  {
    presetId: 'kim-xuan',
    defaultMode: 'default',
    aliases: ['kim xuan', 'kim xuân', 'co xuan', 'cô xuân', 'ma xuan', 'má xuân', 'ba me', 'bà mẹ', 'me', 'mẹ', 'ma', 'má'],
    alternateKeywords: ['chinh kich', 'chính kịch', 'gan giong', 'gằn giọng', 'de doa', 'đe dọa', 'ac', 'ác'],
  },
  {
    presetId: 'hoang-phu-ngoc-tuong',
    defaultMode: 'default',
    aliases: ['hoang phu ngoc tuong', 'hoàng phủ ngọc tường', 'ngoc tuong', 'ngọc tường', 'bac tuong', 'bác tường'],
  },
  {
    presetId: 'ton-nu-hy-khuong',
    defaultMode: 'default',
    aliases: ['ton nu hy khuong', 'tôn nữ hỷ khương', 'hy khuong', 'hỷ khương', 'nu si', 'nữ sĩ'],
  },
  {
    presetId: 'nguyen-ngoc-ngan',
    defaultMode: 'default',
    aliases: ['nguyen ngoc ngan', 'nguyễn ngọc ngạn', 'ngoc ngan', 'ngọc ngạn', 'ong ngan', 'ông ngạn', 'thay giao', 'thầy giáo', 'thay', 'thầy'],
    alternateKeywords: ['hoi hop', 'hồi hộp', 'truyen ma', 'truyện ma', 'kinh di', 'kinh dị', 'lua trai', 'lửa trại'],
  },
  {
    presetId: 'kim-tien',
    defaultMode: 'default',
    aliases: ['kim tien', 'kim tiến', 'co tien', 'cô tiến', 'phat thanh vien', 'phát thanh viên', 'bien tap vien', 'biên tập viên'],
  },
];

export const VALID_TTS_BURST_TAGS: readonly string[] = [
  '<chuckle>',
  '<laugh>',
  '<laughter>',
  '<giggle>',
  '<cackle>',
  '<snicker>',
  '<sigh>',
  '<sob>',
  '<cry>',
  '<whimper>',
  '<breath>',
  '<heavy breath>',
  '<exhales>',
  '<gasp>',
  '<whispers>',
  '<whispering>',
  '<tsk>',
  '<grunt>',
  '<shout>',
  '<short pause>',
  '<long pause>',
] as const;

export const EXTRACT_TTS_TAG_RE =
  /<\s*(?:short\s+pause|long\s+pause|chuckle|laughter|laugh|giggle|cackle|snicker|sigh|sob|cry|whimper|breath|heavy\s+breath|exhales?|gasp|whispering|whispers?|tsk|grunt|shout)\s*>/gi;

const HAS_TTS_TAG_RE =
  /<\s*(?:short\s+pause|long\s+pause|chuckle|laughter|laugh|giggle|cackle|snicker|sigh|sob|cry|whimper|breath|heavy\s+breath|exhales?|gasp|whispering|whispers?|tsk|grunt|shout)\s*>/i;

const INLINE_STAGE_CUE_RE =
  /\[(?:[^\]\n]+)\]|\((?:[^)\n]+)\)/g;

const NON_SPEAKER_LABELS = new Set<string>([
  'luu y',
  'ghi chu',
  'chu y',
  'thoi gian',
  'dia diem',
  'ngay',
  'gio',
  'nguon',
  'tai lieu',
  'chuan bi',
  'muc tieu',
  'noi dung',
  'chu de',
  'ket luan',
  'tom tat',
  'tieu de',
  'tieu de de xuat',
  'cau hat nhan',
  'tac gia',
  'but danh',
  'don vi',
  'doi tuong',
  'hinh thuc',
  'yeu cau',
  'ket qua',
  'bai hoc',
  'cau hoi',
  'tra loi',
  'dap an',
  'phan hoi',
  'lien he',
  'email',
  'zalo',
  'vi du',
  'goi y',
  'chu thich',
  'tham khao',
  'muc dich',
  'do dai',
  'thanh phan',
  'kinh phi',
  'lich trinh',
  'chuong trinh',
  'huong dan',
  'ket noi',
  'http',
  'https',
  'mailto',
  'tel',
]);

const NUMBERED_PROSE_LABEL_RE =
  /^(?:buoc|phan|chuong|muc|cau|bai|ngay|tuan|thang|nam|so|dieu|khoan|ky|gio|doan)\s*\d+[a-z]?$/i;

const TRAILING_PROSE_CONNECTORS = new Set<string>([
  'la',
  'gom',
  'nhu',
  'sau',
  'rang',
  'de',
  'voi',
  'tai',
  've',
  'khi',
  'neu',
  'vi',
  'do',
  'boi',
  'cua',
  'cho',
  'trong',
  'tren',
  'duoi',
  'co',
  'ma',
  'va',
]);

export function extractVocalTags(text: string): string[] {
  const matches = text.match(EXTRACT_TTS_TAG_RE);
  if (!matches) return [];
  return matches.map((m) => m.toLowerCase().replace(/\s+/g, ' '));
}

export function isKnownCanonicalSpeaker(speakerName: string): boolean {
  const clean = normalizeForSearch(speakerName);
  if (!clean) return false;
  for (const entry of CANONICAL_PRESET_ALIASES) {
    for (const alias of entry.aliases) {
      if (
        clean === alias ||
        clean.startsWith(`${alias} `) ||
        clean.endsWith(` ${alias}`) ||
        clean.includes(alias)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function matchSpeakerToPresetId(
  speakerName: string,
  defaultPresetId = 'van-son',
  defaultMode: 'default' | 'alternate' = 'default'
): { voicePresetId: string; voiceMode: 'default' | 'alternate' } {
  const clean = normalizeForSearch(speakerName);
  if (!clean || clean === 'nguoi dan chuyen') {
    return { voicePresetId: defaultPresetId, voiceMode: defaultMode };
  }

  // Exact alias matching
  for (const entry of CANONICAL_PRESET_ALIASES) {
    for (const alias of entry.aliases) {
      if (clean === alias || clean.startsWith(`${alias} `) || clean.endsWith(` ${alias}`)) {
        let mode: 'default' | 'alternate' = entry.defaultMode;
        if (entry.alternateKeywords) {
          for (const kw of entry.alternateKeywords) {
            if (clean.includes(kw)) {
              mode = 'alternate';
              break;
            }
          }
        }
        return { voicePresetId: entry.presetId, voiceMode: mode };
      }
    }
  }

  // Substring matching
  for (const entry of CANONICAL_PRESET_ALIASES) {
    for (const alias of entry.aliases) {
      if (clean.includes(alias)) {
        return { voicePresetId: entry.presetId, voiceMode: entry.defaultMode };
      }
    }
  }

  return { voicePresetId: defaultPresetId, voiceMode: defaultMode };
}

// Check if a line is a standalone stage direction (e.g. [Nhạc hiệu mở đầu], (Tiếng vỗ tay))
export function isStandaloneStageDirection(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  // Bracket check [ ... ]
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return false;
    // If it's a valid TTS burst tag like <chuckle>, it's not a stage direction
    if (HAS_TTS_TAG_RE.test(inner)) return false;
    return true;
  }

  // Parentheses check ( ... )
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return false;
    if (HAS_TTS_TAG_RE.test(inner)) return false;
    return true;
  }

  return false;
}

// Clean in-line stage directions like (cười) or [nhạc nền] that are not valid TTS tags
export function cleanInlineStageDirections(line: string): string {
  // Strip non-tag square brackets [ ... ] unless they contain a valid TTS tag or backchannel
  let cleaned = line.replace(/\[([^\]\n]+)\]/g, (match, inner: string) => {
    if (HAS_TTS_TAG_RE.test(inner) || inner.startsWith('|')) {
      return match;
    }
    return '';
  });

  // Strip non-tag parentheses ( ... ) unless they contain a valid TTS tag
  cleaned = cleaned.replace(/\(([^)\n]+)\)/g, (match, inner: string) => {
    if (HAS_TTS_TAG_RE.test(inner)) {
      return match;
    }
    return '';
  });

  return cleaned.replace(/[ \t]{2,}/g, ' ').trim();
}

const SPEAKER_PREFIX_RE =
  /^\s*(?:\[([^\]\n]+)\]|\*\*([^*]+)\*\*|\*([^*]+)\*|([A-ZÀ-Ỹa-zà-ỹ0-9_.\s\-]{1,36}(?:\s*\([^)\n]+\))?))\s*:(?:\s+(.*)|\s*$)/;

function isLikelyProseLabel(cleanSpeaker: string, isFormattedMarker: boolean): boolean {
  const normalized = normalizeForSearch(cleanSpeaker);
  if (!normalized) return true;
  if (NON_SPEAKER_LABELS.has(normalized)) return true;
  if (NUMBERED_PROSE_LABEL_RE.test(normalized)) return true;

  if (isFormattedMarker) {
    return false;
  }

  // Plain unformatted speaker labels must start with uppercase (Vietnamese proper noun / role)
  if (!/^[A-ZÀ-Ỹ]/.test(cleanSpeaker)) {
    return true;
  }

  // Canonical character alias is always recognized as a speaker
  if (isKnownCanonicalSpeaker(cleanSpeaker)) {
    return false;
  }

  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) {
    return true;
  }

  // Avoid stripping sentences ending with a preposition/verb before a colon ("Mục tiêu gồm: ...")
  const lastWord = words[words.length - 1];
  if (words.length >= 2 && TRAILING_PROSE_CONNECTORS.has(lastWord)) {
    return true;
  }

  return false;
}

export function parseSpeakerPrefix(line: string): {
  speaker: string | null;
  speech: string;
  explicitMarker?: boolean;
} {
  const trimmed = normalizeNfc(line).trim();
  if (!trimmed) {
    return { speaker: null, speech: '' };
  }

  // Never treat URLs or clock timestamps (e.g. 14:30) as speakers
  if (/^(?:https?:\/\/|mailto:|tel:|\d{1,2}:\d{2}\b)/i.test(trimmed)) {
    return { speaker: null, speech: trimmed };
  }

  const match = trimmed.match(SPEAKER_PREFIX_RE);
  if (!match) {
    return { speaker: null, speech: trimmed };
  }

  const isFormattedMarker = Boolean(match[1] || match[2] || match[3]);
  const speakerRaw = (match[1] || match[2] || match[3] || match[4] || '').trim();
  const speechRaw = (match[5] || '').trim();

  // Clean speaker name of inner parentheses (e.g. "Vân Sơn (cười)" -> "Vân Sơn")
  const cleanSpeaker = speakerRaw.replace(/\s*\([^)\n]+\)\s*$/, '').trim();
  const resolvedSpeaker = cleanSpeaker || speakerRaw;

  if (isLikelyProseLabel(resolvedSpeaker, isFormattedMarker)) {
    return { speaker: null, speech: trimmed };
  }

  return {
    speaker: resolvedSpeaker,
    speech: speechRaw,
    explicitMarker: isFormattedMarker,
  };
}

export function parseDialogueScript(
  scriptText: string,
  options: {
    defaultPresetId?: string;
    defaultVoiceMode?: 'default' | 'alternate';
    castOverrides?: Record<string, CastOverrideSetting>;
  } = {}
): ScriptDialogueAnalysis & { hasExplicitSpeakers: boolean; hasStageDirections: boolean } {
  const defaultPresetId = options.defaultPresetId ?? 'van-son';
  const defaultVoiceMode = options.defaultVoiceMode ?? 'default';
  const castOverrides = options.castOverrides ?? {};

  const lines = normalizeNfc(scriptText).split(/\r\n?|\n/);
  const turns: DialogueTurn[] = [];
  const castMap = new Map<string, CastMember>();
  const unrecognizedNotes: string[] = [];

  let currentSpeaker = 'Người dẫn chuyện';
  let turnIndex = 0;
  let explicitSpeakerLineCount = 0;
  let hasStageDirections = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // 1. Check for standalone stage directions
    if (isStandaloneStageDirection(trimmed)) {
      hasStageDirections = true;
      unrecognizedNotes.push(trimmed);
      continue;
    }

    // 2. Check for speaker prefix
    const parsed = parseSpeakerPrefix(trimmed);
    if (parsed.speaker) {
      currentSpeaker = parsed.speaker;
      explicitSpeakerLineCount += 1;
    }

    // 3. Clean inline directions from speech
    const cleanSpeech = cleanInlineStageDirections(parsed.speech);
    if (!cleanSpeech) continue;

    // Detect if this line has unhandled stage bracket that got stripped
    if (cleanSpeech !== parsed.speech.replace(/[ \t]{2,}/g, ' ').trim()) {
      const found = parsed.speech.match(INLINE_STAGE_CUE_RE);
      if (found) {
        for (const item of found) {
          if (!HAS_TTS_TAG_RE.test(item) && !item.startsWith('[|')) {
            hasStageDirections = true;
            unrecognizedNotes.push(item);
          }
        }
      }
    }

    // 4. Resolve voice preset for current speaker
    const override = castOverrides[currentSpeaker];
    const resolved = override
      ? {
          voicePresetId: override.voicePresetId,
          voiceMode: override.voiceMode ?? 'default',
        }
      : matchSpeakerToPresetId(currentSpeaker, defaultPresetId, defaultVoiceMode);

    const vocalTags = extractVocalTags(cleanSpeech);
    turnIndex += 1;

    const turn: DialogueTurn = {
      id: `turn_${turnIndex}`,
      speaker: currentSpeaker,
      cleanSpeaker: currentSpeaker,
      voicePresetId: resolved.voicePresetId,
      voiceMode: resolved.voiceMode,
      speechText: cleanSpeech,
      rawLine: trimmed,
      vocalTags,
    };

    turns.push(turn);

    // Update cast stats
    const existingCast = castMap.get(currentSpeaker);
    const wordsInLine = cleanSpeech.split(/\s+/).filter(Boolean).length;

    if (existingCast) {
      existingCast.lineCount += 1;
      existingCast.wordCount += wordsInLine;
      if (override) {
        existingCast.voicePresetId = override.voicePresetId;
        existingCast.voiceMode = override.voiceMode ?? 'default';
      }
    } else {
      castMap.set(currentSpeaker, {
        speaker: currentSpeaker,
        cleanSpeaker: currentSpeaker,
        voicePresetId: resolved.voicePresetId,
        voiceMode: resolved.voiceMode,
        lineCount: 1,
        wordCount: wordsInLine,
      });
    }
  }

  const cast = Array.from(castMap.values());
  const isMultiSpeaker = cast.length >= 2;
  const hasExplicitSpeakers = explicitSpeakerLineCount > 0;

  // Pure spoken text: dialogue speech concatenated without any speaker names
  const pureSpokenText = turns.map((t) => t.speechText).join('\n\n');

  return {
    isMultiSpeaker,
    hasExplicitSpeakers,
    hasStageDirections,
    cast,
    turns,
    unrecognizedNotes: Array.from(new Set(unrecognizedNotes)),
    pureSpokenText,
  };
}

// Merges consecutive dialogue turns of the same speaker to optimize TTS requests
export function mergeConsecutiveTurns(turns: readonly DialogueTurn[]): DialogueTurn[] {
  if (turns.length === 0) return [];
  const merged: DialogueTurn[] = [];

  for (const turn of turns) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.speaker === turn.speaker &&
      prev.voicePresetId === turn.voicePresetId &&
      prev.voiceMode === turn.voiceMode
    ) {
      prev.speechText = `${prev.speechText}\n${turn.speechText}`;
      prev.rawLine = `${prev.rawLine}\n${turn.rawLine}`;
      prev.vocalTags = Array.from(new Set([...prev.vocalTags, ...turn.vocalTags]));
    } else {
      merged.push({ ...turn });
    }
  }

  return merged;
}
