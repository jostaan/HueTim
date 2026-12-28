import crypto from 'node:crypto';
import {
  normalizePronunciationEntries,
  type PronunciationEntry,
} from '../../../shared/pronunciation.ts';
import { normalizeNfc } from '../../../shared/vi.ts';
import {
  mergeConsecutiveTurns,
  parseDialogueScript,
  type CastOverrideSetting,
} from '../../../shared/scriptDialogue.ts';
import {
  TTS_FIRST_SEGMENT_CHARS,
  TTS_MAX_CHARS_PER_REQUEST,
  TTS_PAUSE_TAGS,
  TTS_TEXT_PART_MAX_CHARS,
} from '../../config/ai.ts';
import {
  resolveVoiceDeliveryMode,
  resolveVoicePreset,
  type VoiceDeliveryMode,
} from './voices.ts';

export interface PronunciationRule {
  from?: string;
  to?: string;
  term?: string;
  spoken?: string;
}

function stripMarkdownFormatting(line: string): string {
  let out = line;
  // Horizontal rules -> empty
  if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(out)) {
    return '';
  }

  // Heading: remove leading #'s and ensure sentence-ending punctuation
  const headingMatch = out.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
  if (headingMatch) {
    out = headingMatch[1];
    out = stripInlineMarkdown(out).trim();
    if (out && !/[.!?…:;]$/.test(out)) {
      out = `${out}.`;
    }
    return out;
  }

  // Blockquote marker
  out = out.replace(/^\s*(?:>\s*)+/, '');
  // Unordered bullet markers
  out = out.replace(/^\s*[-*+]\s+/, '');

  return stripInlineMarkdown(out);
}

function stripInlineMarkdown(text: string): string {
  let out = text;
  // Images ![alt](url) -> alt
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  // Links [label](url) -> label
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  // Inline code `code` -> code
  out = out.replace(/`([^`]+)`/g, '$1');
  // Bold / italic combinations
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '$1');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1');
  out = out.replace(/\*([^*\n]+)\*/g, '$1');
  out = out.replace(/___([^_]+)___/g, '$1');
  out = out.replace(/__([^_]+)__/g, '$1');
  out = out.replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?;:)]|$)/g, '$1$2');
  // Strikethrough
  out = out.replace(/~~([^~]+)~~/g, '$1');
  return out;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function applyPronunciationMap(
  text: string,
  pronunciationMap: readonly PronunciationRule[] = []
): string {
  const normalizedEntries: PronunciationEntry[] = normalizePronunciationEntries(
    pronunciationMap
  );
  if (normalizedEntries.length === 0) {
    return text;
  }

  // Longest entries first; single-pass alternation ensures replaced spoken phonetics are not re-matched
  const sorted = [...normalizedEntries].sort(
    (a, b) => b.term.length - a.term.length
  );
  const termMap = new Map<string, string>();
  for (const entry of sorted) {
    if (!termMap.has(entry.term)) {
      termMap.set(entry.term, entry.spoken);
    }
  }

  const alternation = Array.from(termMap.keys()).map(escapeRegex).join('|');
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${alternation})(?![\\p{L}\\p{N}])`,
    'gu'
  );

  return normalizeNfc(text).replace(pattern, (matched) => {
    return termMap.get(matched) ?? matched;
  });
}

export function prepareNormalizedScriptLines(rawText: string): string {
  const normalized = normalizeNfc(rawText).replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');
  const cleanedLines: string[] = [];

  for (const line of rawLines) {
    if (/^\s*```/.test(line)) {
      continue;
    }
    cleanedLines.push(stripMarkdownFormatting(line));
  }

  return cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function spokenText(
  rawText: string,
  pronunciationMap: readonly PronunciationRule[] = []
): string {
  const joined = prepareNormalizedScriptLines(rawText);

  // Chỉ bóc tách kịch bản khi thực sự có lời thoại nhân vật hoặc chỉ dẫn sân khấu
  const dialogue = parseDialogueScript(joined);
  const hasDialogue =
    dialogue.isMultiSpeaker ||
    dialogue.hasExplicitSpeakers ||
    dialogue.hasStageDirections;
  const speechOnly =
    hasDialogue && dialogue.pureSpokenText ? dialogue.pureSpokenText : joined;

  const finalSpoken = applyPronunciationMap(speechOnly, pronunciationMap);
  return normalizeNfc(finalSpoken);
}

export function applyPauseTagsForTts(
  segmentText: string,
  enabled: boolean = TTS_PAUSE_TAGS
): string {
  const normalized = normalizeNfc(segmentText);
  if (!enabled) {
    return normalized;
  }
  return normalized.replace(/\n{2,}/g, '\n<short pause>\n');
}

export const PAUSE_TAG_RE = /<\s*(?:short|long)\s+pause\s*>/gi;

export const LAUGHTER_BURST_TAG_RE =
  /<\s*(?:chuckle|laughter|laugh|giggle|cackle|snicker)\s*>/gi;

export const BREATHING_BURST_TAG_RE =
  /<\s*(?:breath|heavy\s+breath|exhales?|gasp)\s*>/gi;

export const EMOTIONAL_BURST_TAG_RE =
  /<\s*(?:sigh|sob|cry|whimper|whispering|whispers?|tsk|grunt|shout)\s*>/gi;

export const ALL_EXPRESSIVE_BURST_TAG_RE =
  /<\s*(?:chuckle|laughter|laugh|giggle|cackle|snicker|sigh|sob|cry|whimper|breath|heavy\s+breath|exhales?|gasp|whispering|whispers?|tsk|grunt|shout)\s*>/gi;

export const ALL_TTS_TAG_RE =
  /<\s*(?:short\s+pause|long\s+pause|chuckle|laughter|laugh|giggle|cackle|snicker|sigh|sob|cry|whimper|breath|heavy\s+breath|exhales?|gasp|whispering|whispers?|tsk|grunt|shout)\s*>/gi;

const UNSUPPORTED_INLINE_TAG_RE = /<\s*[a-z][a-z\s]{1,28}\s*>/gi;

export interface SanitizeTtsOptions {
  allowExpressiveTags: boolean;
  isFlagshipTtsModel: boolean;
  voicePresetId?: string;
  voiceMode?: string;
  isMultiSpeaker?: boolean;
}

function collapseConsecutivePauseTags(text: string): string {
  return text
    .replace(/(?:<\s*long\s+pause\s*>\s*){2,}/gi, '<long pause> ')
    .replace(/(?:<\s*short\s+pause\s*>\s*){2,}/gi, '<short pause> ')
    .replace(/<\s*long\s+pause\s*>\s*<\s*short\s+pause\s*>/gi, '<long pause>')
    .replace(/<\s*short\s+pause\s*>\s*<\s*long\s+pause\s*>/gi, '<long pause>');
}

function stripUnsupportedAngleTags(text: string): string {
  return text.replace(UNSUPPORTED_INLINE_TAG_RE, (match) => {
    ALL_TTS_TAG_RE.lastIndex = 0;
    return ALL_TTS_TAG_RE.test(match) ? match : '';
  });
}

export function sanitizeTtsInlineTags(
  segmentText: string,
  options: SanitizeTtsOptions
): string {
  let out = normalizeNfc(segmentText);

  if (!options.isFlagshipTtsModel) {
    // Lite / browser fallback: remove all inline <...> markers cleanly so they are never read aloud
    out = out
      .replace(/<\s*long\s+pause\s*>/gi, '\n\n')
      .replace(/<\s*short\s+pause\s*>/gi, '\n')
      .replace(ALL_TTS_TAG_RE, '')
      .replace(UNSUPPORTED_INLINE_TAG_RE, '')
      // Unwrap backchannels |text| -> text
      .replace(/\|([^|\r\n]+)\|/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return out;
  }

  // Rule 23 (10_Voices): |reaction| backchannel syntax is ONLY for multi-speaker dialogue overlap
  if (!options.isMultiSpeaker) {
    out = out.replace(/\|([^|\r\n]+)\|/g, '$1');
  }

  // Normalize deprecated/alias tag forms toward Google-documented Gemini TTS inline tags
  out = out
    .replace(/<\s*laughter\s*>/gi, '<laugh>')
    .replace(/<\s*whisper\s*>/gi, '<whispers>');

  // Drop invented / unsupported tags (e.g. <smile>, <short laugh>)
  out = stripUnsupportedAngleTags(out);

  const preset = options.voicePresetId;

  // 1. Kim Tiến: Kỷ luật phát thanh nghiêm ngặt, lọc thẻ lấy hơi gắt và biểu cảm cường điệu
  if (!options.allowExpressiveTags || preset === 'kim-tien') {
    out = collapseConsecutivePauseTags(out.replace(ALL_EXPRESSIVE_BURST_TAG_RE, ''))
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return out;
  }

  // 2. Hoàng Phủ Ngọc Tường: Trầm mặc, u hoài triết lý, loại bỏ toàn bộ thẻ cười cợt và la hét
  if (preset === 'hoang-phu-ngoc-tuong') {
    out = out
      .replace(LAUGHTER_BURST_TAG_RE, '')
      .replace(/<\s*(?:shout|cackle|snicker)\s*>/gi, '');
  }

  // 3. Nguyễn Ngọc Ngạn (chế độ mặc định): Nguyên tắc deadpan wit, loại bỏ tự cười <laugh>/<chuckle>
  if (preset === 'nguyen-ngoc-ngan' && options.voiceMode !== 'alternate') {
    out = out.replace(LAUGHTER_BURST_TAG_RE, '');
  }

  // 4. Đạt Phi: Loại bỏ <giggle> để giữ phong thái trầm ổn, đĩnh đạc
  if (preset === 'dat-phi') {
    out = out.replace(/<\s*giggle\s*>/gi, '');
  }

  // 5. Tôn Nữ Hỷ Khương: Loại bỏ cười ồn ào <laugh>, <cackle>, <snicker>, <shout>, <grunt>
  if (preset === 'ton-nu-hy-khuong') {
    out = out.replace(/<\s*(?:laugh|laughter|cackle|snicker|shout|grunt)\s*>/gi, '');
  }

  // Chuẩn hóa chữ thường và dọn các thẻ pause lặp liền nhau
  out = collapseConsecutivePauseTags(
    out.replace(ALL_TTS_TAG_RE, (m) => m.toLowerCase().replace(/\s+/g, ' '))
  )
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return out;
}

function splitParagraphPreservingExact(paragraph: string): string[] {
  const pieces: string[] = [];
  const sentenceRegex =
    /[^.!?…\n]+(?:[.!?…]+["”’)\]]*)?(?:\s+|$)|[.!?…]+["”’)\]]*(?:\s+|$)|\s+/g;
  let match: RegExpExecArray | null;
  while ((match = sentenceRegex.exec(paragraph)) !== null) {
    if (match[0].length > 0) {
      pieces.push(match[0]);
    }
  }
  if (pieces.length === 0 && paragraph.length > 0) {
    pieces.push(paragraph);
  }
  return pieces;
}

function splitOverlongPieceByWords(piece: string, limit: number): string[] {
  if (piece.length <= limit) {
    return [piece];
  }
  const out: string[] = [];
  const wordRegex = /\S+\s*|\s+/g;
  let buf = '';
  let match: RegExpExecArray | null;
  while ((match = wordRegex.exec(piece)) !== null) {
    const token = match[0];
    if (token.length > limit) {
      if (buf.length > 0) {
        out.push(buf);
        buf = '';
      }
      for (let i = 0; i < token.length; i += limit) {
        out.push(token.slice(i, i + limit));
      }
      continue;
    }
    if (buf.length + token.length > limit && buf.length > 0) {
      out.push(buf);
      buf = token;
    } else {
      buf += token;
    }
  }
  if (buf.length > 0) {
    out.push(buf);
  }
  return out;
}

function packExactUnits(
  units: readonly string[],
  firstMax: number,
  maxChars: number
): string[] {
  const segments: string[] = [];
  let current = '';

  const flush = () => {
    if (current.length > 0) {
      segments.push(current);
      current = '';
    }
  };

  for (const unit of units) {
    const activeLimit = segments.length === 0 ? firstMax : maxChars;

    if (unit.length > activeLimit) {
      const sentences = splitParagraphPreservingExact(unit);
      for (const sent of sentences) {
        const sentLimit = segments.length === 0 ? firstMax : maxChars;
        if (sent.length > sentLimit) {
          const wordChunks = splitOverlongPieceByWords(sent, sentLimit);
          for (const wc of wordChunks) {
            const wcLimit = segments.length === 0 ? firstMax : maxChars;
            if (current.length + wc.length > wcLimit && current.length > 0) {
              flush();
            }
            current += wc;
          }
        } else {
          if (current.length + sent.length > sentLimit && current.length > 0) {
            flush();
          }
          current += sent;
        }
      }
      continue;
    }

    if (current.length + unit.length > activeLimit && current.length > 0) {
      flush();
    }
    current += unit;
  }

  flush();

  while (segments.length > 1 && segments[segments.length - 1].trim().length === 0) {
    const tail = segments.pop()!;
    segments[segments.length - 1] += tail;
  }

  return segments;
}

export function planSegments(
  preparedSpokenText: string,
  firstMax = TTS_FIRST_SEGMENT_CHARS,
  maxChars = TTS_MAX_CHARS_PER_REQUEST
): string[] {
  const input = normalizeNfc(preparedSpokenText);
  if (!input.trim()) {
    return [];
  }

  const paragraphs: string[] = [];
  const paraRegex = /[^\n]+\n*|\n+/g;
  let match: RegExpExecArray | null;
  while ((match = paraRegex.exec(input)) !== null) {
    if (match[0].length > 0) {
      paragraphs.push(match[0]);
    }
  }

  const segments = packExactUnits(paragraphs, firstMax, maxChars);

  if (segments.join('') !== input) {
    throw new Error(
      'Lỗi nội bộ khi chia đoạn TTS: nối các đoạn không khớp văn bản gốc.'
    );
  }

  return segments;
}

export interface StyledTextPart {
  text: string;
  emotionCue?: string;
}

function detectEmotionCueForUnit(unit: string): string | undefined {
  const lower = unit.toLowerCase();
  const hasSorrow = /<\s*(?:sigh|sob|whimper)\s*>/.test(lower);
  const hasCheerful = /<\s*(?:chuckle|laugh|laughter|snicker|giggle)\s*>/.test(lower);
  const hasWhisper = /<\s*(?:whispers?|whispering)\s*>/.test(lower);
  const hasGasp = /<\s*gasp\s*>/.test(lower);

  if (hasWhisper) {
    return 'quiet, hushed and intimate';
  }
  if (hasSorrow && !hasCheerful) {
    return 'soft, poignant and emotionally restrained';
  }
  if (hasCheerful && !hasSorrow) {
    return 'lighthearted, warm and gently amused';
  }
  if (hasGasp && !hasCheerful) {
    return 'startled, urgent and expressive';
  }
  return undefined;
}

export function splitSegmentIntoStyledParts(
  segmentText: string,
  maxPartChars: number = TTS_TEXT_PART_MAX_CHARS,
  allowExpressiveTags = true
): StyledTextPart[] {
  const input = normalizeNfc(segmentText);
  if (!input.trim()) {
    return [];
  }

  if (!allowExpressiveTags) {
    return splitSegmentIntoTextParts(input, maxPartChars).map((text) => ({ text }));
  }

  // Split into sentence units preserving exact whitespace & newlines so join is 100% lossless
  const paragraphs: string[] = [];
  const paraRegex = /[^\n]+\n*|\n+/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = paraRegex.exec(input)) !== null) {
    if (pMatch[0].length > 0) {
      paragraphs.push(pMatch[0]);
    }
  }

  const atomicUnits: Array<{ text: string; emotionCue?: string }> = [];
  for (const para of paragraphs) {
    const sentences = splitParagraphPreservingExact(para);
    for (const sent of sentences) {
      if (sent.length > maxPartChars) {
        const subChunks = splitOverlongPieceByWords(sent, maxPartChars);
        for (const chunk of subChunks) {
          atomicUnits.push({
            text: chunk,
            emotionCue: detectEmotionCueForUnit(chunk),
          });
        }
      } else {
        atomicUnits.push({
          text: sent,
          emotionCue: detectEmotionCueForUnit(sent),
        });
      }
    }
  }

  const hasAnyEmotionCue = atomicUnits.some((u) => Boolean(u.emotionCue));
  if (!hasAnyEmotionCue) {
    return splitSegmentIntoTextParts(input, maxPartChars).map((text) => ({ text }));
  }

  // Group consecutive units sharing the same emotional register while respecting maxPartChars
  const parts: StyledTextPart[] = [];
  let bufText = '';
  let bufMood: string | undefined = atomicUnits[0]?.emotionCue;

  for (const unit of atomicUnits) {
    const moodChanged =
      bufText.trim().length > 0 &&
      unit.text.trim().length > 0 &&
      (unit.emotionCue ?? '') !== (bufMood ?? '');
    const exceedsCap =
      bufText.length > 0 && bufText.length + unit.text.length > maxPartChars;

    if (moodChanged || exceedsCap) {
      parts.push({
        text: bufText,
        ...(bufMood ? { emotionCue: bufMood } : {}),
      });
      bufText = unit.text;
      bufMood = unit.emotionCue;
    } else {
      bufText += unit.text;
      if (!bufMood && unit.emotionCue) {
        bufMood = unit.emotionCue;
      }
    }
  }

  if (bufText.length > 0) {
    if (parts.length > 0 && bufText.trim().length === 0) {
      parts[parts.length - 1].text += bufText;
    } else {
      parts.push({
        text: bufText,
        ...(bufMood ? { emotionCue: bufMood } : {}),
      });
    }
  }

  if (parts.map((p) => p.text).join('') !== input) {
    return [{ text: input }];
  }
  return parts;
}

export function splitSegmentIntoTextParts(
  segmentText: string,
  maxPartChars: number = TTS_TEXT_PART_MAX_CHARS
): string[] {
  const input = normalizeNfc(segmentText);
  if (!input.trim()) {
    return [];
  }
  if (input.length <= maxPartChars) {
    return [input];
  }

  const paragraphs: string[] = [];
  const paraRegex = /[^\n]+\n*|\n+/g;
  let match: RegExpExecArray | null;
  while ((match = paraRegex.exec(input)) !== null) {
    if (match[0].length > 0) {
      paragraphs.push(match[0]);
    }
  }

  const parts = packExactUnits(paragraphs, maxPartChars, maxPartChars);
  if (parts.join('') !== input) {
    return [input];
  }
  return parts;
}

export function computeTtsTextHash(options: {
  spoken: string;
  voiceName: string;
  styleVersion: string;
  voicePresetId?: string;
  rhythmId?: string;
  pronunciationHash?: string;
  pauseTags?: boolean;
  voiceMode?: string;
}): string {
  const fields: Array<string | boolean> = [
    normalizeNfc(options.spoken),
    options.voicePresetId ?? '',
    options.voiceName,
    options.styleVersion,
    options.rhythmId ?? '',
    options.pronunciationHash ?? '',
    options.pauseTags ?? TTS_PAUSE_TAGS,
  ];
  if (options.voiceMode && options.voiceMode !== 'default') {
    fields.push(options.voiceMode);
  }
  const canonical = JSON.stringify(fields);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function computeAudioId(contentId: string, textHash: string): string {
  return crypto
    .createHash('sha256')
    .update(`${contentId}:${textHash}`, 'utf8')
    .digest('hex')
    .slice(0, 20);
}

export interface PlannedAudioSegment {
  index: number;
  text: string;
  speaker: string;
  voicePresetId: string;
  voiceMode: VoiceDeliveryMode;
  voiceName: string;
  styleVersion: string;
}

export function computeMultiSpeakerTtsTextHash(options: {
  segments: readonly PlannedAudioSegment[];
  rhythmId?: string;
  pauseTags?: boolean;
}): string {
  const canonical = JSON.stringify([
    'multi-v1',
    options.rhythmId ?? '',
    options.pauseTags ?? TTS_PAUSE_TAGS,
    options.segments.map((seg) => [
      normalizeNfc(seg.text),
      seg.voicePresetId,
      seg.voiceName,
      seg.voiceMode,
      seg.styleVersion,
    ]),
  ]);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function planDialogueAudioSegments(options: {
  rawText: string;
  defaultVoicePresetId?: string;
  defaultVoiceMode?: VoiceDeliveryMode;
  voiceOverrides?: Readonly<Record<string, unknown>>;
  castOverrides?: Record<string, CastOverrideSetting>;
  pronunciation?: readonly PronunciationRule[];
  rhythmId?: string;
  pauseTags?: boolean;
}): {
  dialogue: ReturnType<typeof parseDialogueScript>;
  isMultiVoice: boolean;
  spokenPreview: string;
  segments: PlannedAudioSegment[];
  textHash: string;
} {
  const defaultVoice = resolveVoicePreset(
    options.defaultVoicePresetId,
    options.voiceOverrides
  );
  const defaultMode = resolveVoiceDeliveryMode(
    defaultVoice,
    options.defaultVoiceMode
  );
  const castOverrides = options.castOverrides ?? {};
  const joined = prepareNormalizedScriptLines(options.rawText);

  const dialogue = parseDialogueScript(joined, {
    defaultPresetId: defaultVoice.id,
    defaultVoiceMode: defaultMode,
    castOverrides,
  });

  const isDialogueActive = dialogue.isMultiSpeaker || dialogue.hasExplicitSpeakers;

  if (!isDialogueActive) {
    const baseSpeech =
      dialogue.hasStageDirections && dialogue.pureSpokenText
        ? dialogue.pureSpokenText
        : joined;
    const spoken = normalizeNfc(
      applyPronunciationMap(baseSpeech, options.pronunciation)
    );
    const rawSegs = planSegments(spoken);
    const segments: PlannedAudioSegment[] = rawSegs.map((chunk, idx) => ({
      index: idx,
      text: chunk,
      speaker: 'Người dẫn chuyện',
      voicePresetId: defaultVoice.id,
      voiceMode: defaultMode,
      voiceName: defaultVoice.voiceName,
      styleVersion: defaultVoice.styleVersion,
    }));
    const textHash = computeTtsTextHash({
      spoken,
      voicePresetId: defaultVoice.id,
      voiceName: defaultVoice.voiceName,
      styleVersion: defaultVoice.styleVersion,
      rhythmId: options.rhythmId,
      pauseTags: options.pauseTags ?? TTS_PAUSE_TAGS,
      voiceMode: defaultMode,
    });
    return {
      dialogue,
      isMultiVoice: false,
      spokenPreview: spoken,
      segments,
      textHash,
    };
  }

  const mergedTurns = mergeConsecutiveTurns(dialogue.turns);
  const segments: PlannedAudioSegment[] = [];
  const spokenTurnTexts: string[] = [];

  for (const turn of mergedTurns) {
    const turnSpoken = normalizeNfc(
      applyPronunciationMap(turn.speechText, options.pronunciation)
    );
    if (!turnSpoken.trim()) {
      continue;
    }
    spokenTurnTexts.push(turnSpoken);

    const turnVoice = resolveVoicePreset(
      turn.voicePresetId,
      options.voiceOverrides
    );
    const turnMode = resolveVoiceDeliveryMode(turnVoice, turn.voiceMode);
    const firstLimit =
      segments.length === 0 ? TTS_FIRST_SEGMENT_CHARS : TTS_MAX_CHARS_PER_REQUEST;
    const chunks = planSegments(
      turnSpoken,
      firstLimit,
      TTS_MAX_CHARS_PER_REQUEST
    );

    for (const chunk of chunks) {
      segments.push({
        index: segments.length,
        text: chunk,
        speaker: turn.speaker,
        voicePresetId: turnVoice.id,
        voiceMode: turnMode,
        voiceName: turnVoice.voiceName,
        styleVersion: turnVoice.styleVersion,
      });
    }
  }

  const spokenPreview = spokenTurnTexts.join('\n\n');
  const usesDistinctOrCustomCast =
    dialogue.isMultiSpeaker ||
    segments.some(
      (s) =>
        s.voicePresetId !== defaultVoice.id || s.voiceMode !== defaultMode
    );

  const textHash = usesDistinctOrCustomCast
    ? computeMultiSpeakerTtsTextHash({
        segments,
        rhythmId: options.rhythmId,
        pauseTags: options.pauseTags ?? TTS_PAUSE_TAGS,
      })
    : computeTtsTextHash({
        spoken: spokenPreview,
        voicePresetId: defaultVoice.id,
        voiceName: defaultVoice.voiceName,
        styleVersion: defaultVoice.styleVersion,
        rhythmId: options.rhythmId,
        pauseTags: options.pauseTags ?? TTS_PAUSE_TAGS,
        voiceMode: defaultMode,
      });

  return {
    dialogue,
    isMultiVoice: usesDistinctOrCustomCast,
    spokenPreview,
    segments,
    textHash,
  };
}
