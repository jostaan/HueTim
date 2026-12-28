import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TTS_FIRST_SEGMENT_CHARS,
  TTS_MAX_CHARS_PER_REQUEST,
  TTS_TEXT_PART_MAX_CHARS,
} from '../../config/ai.ts';
import {
  applyPauseTagsForTts,
  applyPronunciationMap,
  computeAudioId,
  computeTtsTextHash,
  planDialogueAudioSegments,
  planSegments,
  sanitizeTtsInlineTags,
  splitSegmentIntoStyledParts,
  splitSegmentIntoTextParts,
  spokenText,
} from './textPrep.ts';

test('spokenText strips Markdown while preserving Vietnamese words and converts headings to sentences', () => {
  const raw = [
    '# Lửa trại đêm thứ Bảy',
    '',
    'Đây là **bản tin** về *Liên đoàn Non Nước* tại [trang chủ](https://example.com).',
    '- Mục một với `mã` và > trích dẫn',
    '---',
    'HĐVN đồng hành cùng thiếu sinh.',
  ].join('\n');

  const out = spokenText(raw, [{ term: 'HĐVN', spoken: 'Hướng đạo Việt Nam' }]);
  assert.equal(out.includes('#'), false);
  assert.equal(out.includes('**'), false);
  assert.equal(out.includes('https://example.com'), false);
  assert.equal(out.includes('---'), false);
  assert.equal(out.startsWith('Lửa trại đêm thứ Bảy.'), true);
  assert.equal(out.includes('Hướng đạo Việt Nam đồng hành cùng thiếu sinh.'), true);
  assert.equal(out, out.normalize('NFC'));
});

test('applyPronunciationMap is case-sensitive, matches whole words, and prefers longer phrases without mutating raw text', () => {
  const rawArticle = 'HĐVN và Liên đoàn Hướng đạo bàn về hđvn hoặc HĐVNa.';
  const dict = [
    { term: 'HĐVN', spoken: 'Hướng đạo Việt Nam' },
    { term: 'Liên đoàn', spoken: 'Liên đoàn gốc' },
    { term: 'Liên đoàn Hướng đạo', spoken: 'Liên đoàn Hướng đạo sinh' },
  ];

  const replaced = applyPronunciationMap(rawArticle, dict);
  assert.equal(
    replaced,
    'Hướng đạo Việt Nam và Liên đoàn Hướng đạo sinh bàn về hđvn hoặc HĐVNa.'
  );
  // Original string stays untouched
  assert.equal(rawArticle, 'HĐVN và Liên đoàn Hướng đạo bàn về hđvn hoặc HĐVNa.');
});

test('applyPauseTagsForTts honors TTS_PAUSE_TAGS flag cleanly', () => {
  const seg = 'Đoạn một kết thúc.\n\nĐoạn hai bắt đầu.';
  assert.equal(applyPauseTagsForTts(seg, false), seg);
  const withPauses = applyPauseTagsForTts(seg, true);
  assert.ok(withPauses.includes('<short pause>'));
  assert.ok(withPauses.includes('Đoạn hai bắt đầu.'));
});

test('sanitizeTtsInlineTags enforces Kim Tiến strict broadcast discipline and cleans tags on Lite fallback', () => {
  const sample =
    'Chào mừng bạn <chuckle> <short pause> đến với bản tin <sigh> <heavy breath> cuối tuần.<long pause>Tin thứ nhất.';

  const flagshipExpressive = sanitizeTtsInlineTags(sample, {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
  });
  assert.ok(flagshipExpressive.includes('<chuckle>'));
  assert.ok(flagshipExpressive.includes('<short pause>'));
  assert.ok(flagshipExpressive.includes('<heavy breath>'));

  const kimTienDisciplined = sanitizeTtsInlineTags(sample, {
    allowExpressiveTags: false,
    isFlagshipTtsModel: true,
    voicePresetId: 'kim-tien',
  });
  assert.equal(kimTienDisciplined.includes('<chuckle>'), false);
  assert.equal(kimTienDisciplined.includes('<sigh>'), false);
  assert.equal(kimTienDisciplined.includes('<heavy breath>'), false);
  assert.ok(kimTienDisciplined.includes('<short pause>'));
  assert.ok(kimTienDisciplined.includes('<long pause>'));

  const liteFallback = sanitizeTtsInlineTags('Chào |đồng đội| <chuckle> <short pause> vui vẻ.', {
    allowExpressiveTags: true,
    isFlagshipTtsModel: false,
  });
  assert.equal(liteFallback.includes('<'), false);
  assert.equal(liteFallback.includes('chuckle'), false);
  assert.equal(liteFallback.includes('short pause'), false);
  assert.equal(liteFallback.includes('|'), false);
  assert.ok(liteFallback.includes('đồng đội'));
});

test('sanitizeTtsInlineTags enforces character-specific deadpan, single-speaker |reaction| unwrap, and tag normalization', () => {
  const humorousDraft =
    'Thưa quý vị, <short pause> <short pause> một câu chuyện vui <chuckle> <laughter> <smile> bên bờ sông <whisper> huyền bí |phản hồi|.';

  // 0. Flagship single-speaker normalizes <laughter>-><laugh>, <whisper>-><whispers>, drops <smile>, collapses pauses, unwraps |reaction|
  const singleSpeakerNormalized = sanitizeTtsInlineTags(humorousDraft, {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
    voicePresetId: 'bich-ngoc',
    isMultiSpeaker: false,
  });
  assert.ok(singleSpeakerNormalized.includes('<laugh>'));
  assert.equal(singleSpeakerNormalized.includes('<laughter>'), false);
  assert.ok(singleSpeakerNormalized.includes('<whispers>'));
  assert.equal(singleSpeakerNormalized.includes('<smile>'), false);
  assert.equal(singleSpeakerNormalized.includes('|'), false);
  assert.ok(singleSpeakerNormalized.includes('phản hồi'));
  assert.equal(
    (singleSpeakerNormalized.match(/<short pause>/g) ?? []).length,
    1
  );

  // Multi-speaker preserves |reaction| on flagship TTS
  const multiSpeakerKept = sanitizeTtsInlineTags('Anh nói hay lắm |đúng rồi|!', {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
    voicePresetId: 'van-son',
    isMultiSpeaker: true,
  });
  assert.ok(multiSpeakerKept.includes('|đúng rồi|'));

  // 1. Nguyễn Ngọc Ngạn (default mode): deadpan -> removes chuckle and laugh, keeps pauses and whispers
  const nnnDefault = sanitizeTtsInlineTags(humorousDraft, {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
    voicePresetId: 'nguyen-ngoc-ngan',
    voiceMode: 'default',
  });
  assert.equal(nnnDefault.includes('<chuckle>'), false);
  assert.equal(nnnDefault.includes('<laugh>'), false);
  assert.ok(nnnDefault.includes('<short pause>'));
  assert.ok(nnnDefault.includes('<whispers>'));

  // 2. Hoàng Phủ Ngọc Tường: deep melancholy -> no laughing/chuckle/shout
  const hpng = sanitizeTtsInlineTags('Huế u uẩn <long pause> trăng mờ <laugh> <shout> khẽ thở <breath>.', {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
    voicePresetId: 'hoang-phu-ngoc-tuong',
  });
  assert.equal(hpng.includes('<laugh>'), false);
  assert.equal(hpng.includes('<shout>'), false);
  assert.ok(hpng.includes('<long pause>'));
  assert.ok(hpng.includes('<breath>'));

  // 3. Đạt Phi: no giggle
  const datPhi = sanitizeTtsInlineTags('Hào khí ngút trời <giggle> <short pause> vung gươm <grunt>!', {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
    voicePresetId: 'dat-phi',
  });
  assert.equal(datPhi.includes('<giggle>'), false);
  assert.ok(datPhi.includes('<short pause>'));
  assert.ok(datPhi.includes('<grunt>'));

  // 4. Tôn Nữ Hỷ Khương: no loud laughter/shout, allows gentle chuckle and whisper
  const hyKhuong = sanitizeTtsInlineTags('Thủ thỉ tâm tình <whispers> câu thơ <chuckle> cười lớn <laugh> <shout>.', {
    allowExpressiveTags: true,
    isFlagshipTtsModel: true,
    voicePresetId: 'ton-nu-hy-khuong',
  });
  assert.equal(hyKhuong.includes('<laugh>'), false);
  assert.equal(hyKhuong.includes('<shout>'), false);
  assert.ok(hyKhuong.includes('<whispers>'));
  assert.ok(hyKhuong.includes('<chuckle>'));
});

test('splitSegmentIntoStyledParts splits emotional shifts into per-part cues losslessly', () => {
  const dramatic =
    'Cả Đội bước vào rừng chiều lặng lẽ. <chuckle> Bạn Đội phó kể câu chuyện hài làm mọi người bật cười. <whispers> Rồi bỗng nhiên tiếng gió rít qua tán thông nghe thật khẽ.';
  const styled = splitSegmentIntoStyledParts(dramatic, TTS_TEXT_PART_MAX_CHARS, true);
  assert.equal(styled.length, 3);
  assert.equal(styled[0].emotionCue, undefined);
  assert.ok(styled[1].emotionCue?.includes('warm'));
  assert.ok(styled[2].emotionCue?.includes('hushed'));
  assert.equal(styled.map((p) => p.text).join(''), dramatic.normalize('NFC'));
});

test('splitSegmentIntoTextParts losslessly chunks >1200-char segments to avoid voice drift', () => {
  const sentence = 'Đội trưởng tập hợp cả đội bên ánh lửa trại ấm áp giữa rừng thông. ';
  const longSeg = `${sentence.repeat(18)}\n\n${sentence.repeat(20)}`;
  assert.ok(longSeg.length > TTS_TEXT_PART_MAX_CHARS);

  const parts = splitSegmentIntoTextParts(longSeg);
  assert.ok(parts.length >= 2);
  for (const part of parts) {
    assert.ok(part.length <= TTS_TEXT_PART_MAX_CHARS);
  }
  assert.equal(parts.join(''), longSeg.normalize('NFC'));
});

test('spokenText normalizes NFD input to NFC', () => {
  const nfd = 'Hu\u031bo\u031bng \u0111a\u0323o Vi\u00ea\u0323t Nam'.normalize('NFD');
  const out = spokenText(nfd);
  assert.equal(out, out.normalize('NFC'));
});

test('planSegments enforces first segment <= 900 chars, next <= 3500 chars, and lossless join', () => {
  const sentence =
    'Chiều thứ Bảy, các đội sinh hoạt dựng lều chữ A trên bãi cỏ xanh ven sông. ';
  const para1 = sentence.repeat(10); // ~750 chars
  const para2 = sentence.repeat(12); // ~900 chars
  const para3 = sentence.repeat(55); // ~4125 chars (> 3500, must split cleanly at sentence boundaries)
  const full = `${para1}\n\n${para2}\n\n${para3}`;

  const segments = planSegments(full);
  assert.ok(segments.length >= 3);
  assert.ok(segments[0].length <= TTS_FIRST_SEGMENT_CHARS);
  for (let i = 1; i < segments.length; i += 1) {
    assert.ok(segments[i].length <= TTS_MAX_CHARS_PER_REQUEST);
  }
  assert.equal(segments.join(''), full.normalize('NFC'));
});

test('computeTtsTextHash and computeAudioId are deterministic and sensitive to voice, mode, rhythm, and pronunciation changes', () => {
  const base = {
    spoken: 'Xin chào anh chị em.',
    voicePresetId: 'nguyen-ngoc-ngan',
    voiceName: 'Sadaltager',
    rhythmId: 'nhanh-gon',
    styleVersion: 'p10-v1',
    pronunciationHash: 'none',
    pauseTags: false,
  };

  const h1 = computeTtsTextHash(base);
  const h2 = computeTtsTextHash({ ...base, voiceMode: 'default' });
  const hModeDiff = computeTtsTextHash({ ...base, voiceMode: 'alternate' });
  const hVoiceDiff = computeTtsTextHash({ ...base, voiceName: 'Puck' });
  const hRhythmDiff = computeTtsTextHash({ ...base, rhythmId: 'am-va-cham' });
  const hPronDiff = computeTtsTextHash({ ...base, pronunciationHash: 'abcd1234' });

  assert.equal(h1, h2);
  assert.notEqual(h1, hModeDiff);
  assert.notEqual(h1, hVoiceDiff);
  assert.notEqual(h1, hRhythmDiff);
  assert.notEqual(h1, hPronDiff);

  const id1 = computeAudioId('cnt_abc123', h1);
  const id2 = computeAudioId('cnt_abc123', h1);
  assert.equal(id1, id2);
  assert.match(id1, /^[a-f0-9]{20}$/);
});

test('spokenText keeps prose headings, URLs, and timestamps intact in non-dialogue articles', () => {
  const article = [
    '# Thông báo trại hè',
    '',
    'Thời gian: 07h30 sáng Chủ nhật.',
    'Địa điểm: Công viên Tao Đàn.',
    'Lưu ý: Các em nhớ mang bình nước và xem hướng dẫn tại https://huetim.vn.',
    'Lúc 14:30 sẽ tập trung hàng đội.',
  ].join('\n');

  const out = spokenText(article);
  assert.ok(out.includes('Thời gian: 07h30 sáng Chủ nhật.'));
  assert.ok(out.includes('Địa điểm: Công viên Tao Đàn.'));
  assert.ok(out.includes('Lưu ý: Các em nhớ mang bình nước'));
  assert.ok(out.includes('14:30 sẽ tập trung hàng đội.'));
});

test('planDialogueAudioSegments merges consecutive turns, assigns character voices, and updates hash on castOverrides', () => {
  const script = [
    'Vân Sơn: Xin chào các em <chuckle>.',
    'Vân Sơn: Hôm nay đi cắm trại nhé.',
    'Bích Ngọc: Dạ em sẵn sàng rồi <giggle>!',
  ].join('\n');

  const p1 = planDialogueAudioSegments({
    rawText: script,
    defaultVoicePresetId: 'van-son',
  });
  assert.equal(p1.isMultiVoice, true);
  assert.equal(p1.segments.length, 2);
  assert.equal(p1.segments[0].voicePresetId, 'van-son');
  assert.ok(p1.segments[0].text.includes('Xin chào các em'));
  assert.ok(p1.segments[0].text.includes('Hôm nay đi cắm trại'));
  assert.equal(p1.segments[1].voicePresetId, 'bich-ngoc');

  const p2 = planDialogueAudioSegments({
    rawText: script,
    defaultVoicePresetId: 'van-son',
    castOverrides: {
      'Bích Ngọc': { voicePresetId: 'kim-xuan', voiceMode: 'alternate' },
    },
  });
  assert.equal(p2.segments[1].voicePresetId, 'kim-xuan');
  assert.equal(p2.segments[1].voiceMode, 'alternate');
  assert.notEqual(p1.textHash, p2.textHash);
});
