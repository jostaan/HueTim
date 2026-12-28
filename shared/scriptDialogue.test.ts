import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanInlineStageDirections,
  extractVocalTags,
  isStandaloneStageDirection,
  matchSpeakerToPresetId,
  mergeConsecutiveTurns,
  parseDialogueScript,
  parseSpeakerPrefix,
} from './scriptDialogue.ts';

test('parseSpeakerPrefix accurately extracts character name and speech text without colon', () => {
  const t1 = parseSpeakerPrefix('Vân Sơn: Chào quý vị <chuckle>!');
  assert.equal(t1.speaker, 'Vân Sơn');
  assert.equal(t1.speech, 'Chào quý vị <chuckle>!');

  const t2 = parseSpeakerPrefix('[Hoài Linh]: Dạ thưa má con mới về <sigh>.');
  assert.equal(t2.speaker, 'Hoài Linh');
  assert.equal(t2.speech, 'Dạ thưa má con mới về <sigh>.');

  const t3 = parseSpeakerPrefix('**Đạt Phi**: Hào khí ngút trời <grunt>!');
  assert.equal(t3.speaker, 'Đạt Phi');
  assert.equal(t3.speech, 'Hào khí ngút trời <grunt>!');

  const t4 = parseSpeakerPrefix('Thành Lộc (cười khẩy): Tôi không hề bất ngờ.');
  assert.equal(t4.speaker, 'Thành Lộc');
  assert.equal(t4.speech, 'Tôi không hề bất ngờ.');

  const t5 = parseSpeakerPrefix('Hôm nay trời đẹp và trong xanh.');
  assert.equal(t5.speaker, null);
  assert.equal(t5.speech, 'Hôm nay trời đẹp và trong xanh.');
});

test('isStandaloneStageDirection identifies sound cues and ignores valid vocal burst tags', () => {
  assert.equal(isStandaloneStageDirection('[Nhạc hiệu mở đầu 5 giây]'), true);
  assert.equal(isStandaloneStageDirection('(Tiếng củi nổ lách tách)'), true);
  assert.equal(isStandaloneStageDirection('[Fade out]'), true);

  // Valid TTS tags are NOT stage directions
  assert.equal(isStandaloneStageDirection('<chuckle>'), false);
  assert.equal(isStandaloneStageDirection('<short pause>'), false);
});

test('cleanInlineStageDirections strips bracketed non-vocal stage cues while preserving valid Gemini vocal burst tags', () => {
  const line =
    'Chào em [cười tươi] hôm nay <chuckle> đi cắm trại (vỗ tay) vui quá <long pause> nhé!';
  const cleaned = cleanInlineStageDirections(line);

  assert.equal(cleaned.includes('[cười tươi]'), false);
  assert.equal(cleaned.includes('(vỗ tay)'), false);
  assert.ok(cleaned.includes('<chuckle>'));
  assert.ok(cleaned.includes('<long pause>'));
});

test('matchSpeakerToPresetId resolves 10 regional voices and contextual modes from aliases', () => {
  assert.equal(matchSpeakerToPresetId('Vân Sơn').voicePresetId, 'van-son');
  assert.equal(matchSpeakerToPresetId('Anh Bốn Hoài Linh').voicePresetId, 'hoai-linh');
  assert.equal(matchSpeakerToPresetId('Bích Ngọc').voicePresetId, 'bich-ngoc');
  assert.equal(matchSpeakerToPresetId('Cô Kim Tiến VTV').voicePresetId, 'kim-tien');
  assert.equal(matchSpeakerToPresetId('Tôn Nữ Hỷ Khương').voicePresetId, 'ton-nu-hy-khuong');
  assert.equal(matchSpeakerToPresetId('Bác Hoàng Phủ Ngọc Tường').voicePresetId, 'hoang-phu-ngoc-tuong');

  // Contextual alternate modes
  const nnnGhost = matchSpeakerToPresetId('Nguyễn Ngọc Ngạn (chuyện ma lửa trại)');
  assert.equal(nnnGhost.voicePresetId, 'nguyen-ngoc-ngan');
  assert.equal(nnnGhost.voiceMode, 'alternate');

  const locMonologue = matchSpeakerToPresetId('Thành Lộc (độc thoại nội tâm)');
  assert.equal(locMonologue.voicePresetId, 'thanh-loc');
  assert.equal(locMonologue.voiceMode, 'alternate');

  const phiWuxia = matchSpeakerToPresetId('Đạt Phi (võ hiệp)');
  assert.equal(phiWuxia.voicePresetId, 'dat-phi');
  assert.equal(phiWuxia.voiceMode, 'alternate');

  // Unknown defaults
  assert.equal(matchSpeakerToPresetId('Nhân vật bí ẩn', 'dat-phi').voicePresetId, 'dat-phi');
});

test('parseDialogueScript parses multi-speaker script, isolates pure speech and extracts cast stats', () => {
  const script = `
[Nhạc hiệu mở đầu 3s]
Vân Sơn: Chào bạn đến với Tòa soạn Huệ Tím <chuckle>!
Bích Ngọc: Dạ em chào anh <giggle>! Hôm nay Đội mình đi đâu vậy?
Vân Sơn: Chúng ta sẽ cùng nhau lên đồi thông ôn lại Lời hứa Hướng đạo.
(Tiếng chim hót líu lo)
Thành Lộc: Các em nhớ mang theo túi sơ cấp cứu <short pause> nhé!
`;

  const parsed = parseDialogueScript(script);

  assert.equal(parsed.isMultiSpeaker, true);
  assert.equal(parsed.cast.length, 3);

  const castNames = parsed.cast.map((c) => c.speaker);
  assert.ok(castNames.includes('Vân Sơn'));
  assert.ok(castNames.includes('Bích Ngọc'));
  assert.ok(castNames.includes('Thành Lộc'));

  // Pure spoken text MUST NOT contain character names or colons!
  assert.equal(parsed.pureSpokenText.includes('Vân Sơn:'), false);
  assert.equal(parsed.pureSpokenText.includes('Bích Ngọc:'), false);
  assert.equal(parsed.pureSpokenText.includes('Thành Lộc:'), false);

  // Pure spoken text must preserve vocal burst tags
  assert.ok(parsed.pureSpokenText.includes('<chuckle>'));
  assert.ok(parsed.pureSpokenText.includes('<giggle>'));
  assert.ok(parsed.pureSpokenText.includes('<short pause>'));

  // Stage directions must be in unrecognizedNotes and omitted from speech
  assert.ok(parsed.unrecognizedNotes.some((n) => n.includes('Nhạc hiệu mở đầu')));
  assert.equal(parsed.pureSpokenText.includes('Nhạc hiệu'), false);
  assert.equal(parsed.pureSpokenText.includes('chim hót'), false);
});

test('mergeConsecutiveTurns combines back-to-back lines of the same speaker', () => {
  const turns = [
    {
      id: '1',
      speaker: 'Vân Sơn',
      cleanSpeaker: 'Vân Sơn',
      voicePresetId: 'van-son',
      voiceMode: 'default' as const,
      speechText: 'Câu thứ nhất <chuckle>.',
      rawLine: 'Vân Sơn: Câu thứ nhất <chuckle>.',
      vocalTags: ['<chuckle>'],
    },
    {
      id: '2',
      speaker: 'Vân Sơn',
      cleanSpeaker: 'Vân Sơn',
      voicePresetId: 'van-son',
      voiceMode: 'default' as const,
      speechText: 'Câu thứ hai cùng người nói.',
      rawLine: 'Vân Sơn: Câu thứ hai cùng người nói.',
      vocalTags: [],
    },
    {
      id: '3',
      speaker: 'Bích Ngọc',
      cleanSpeaker: 'Bích Ngọc',
      voicePresetId: 'bich-ngoc',
      voiceMode: 'default' as const,
      speechText: 'Người khác lên tiếng.',
      rawLine: 'Bích Ngọc: Người khác lên tiếng.',
      vocalTags: [],
    },
  ];

  const merged = mergeConsecutiveTurns(turns);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].speaker, 'Vân Sơn');
  assert.ok(merged[0].speechText.includes('Câu thứ nhất'));
  assert.ok(merged[0].speechText.includes('Câu thứ hai'));
  assert.equal(merged[1].speaker, 'Bích Ngọc');
});

test('parseSpeakerPrefix ignores URLs, timestamps, numbered prose headings, and common article labels', () => {
  const cases = [
    'https://huetim.vn/tin-tuc/trai-he',
    '14:30 Khai mạc trại hè toàn quốc',
    'Thời gian: 07h30 sáng Chủ nhật tại công viên.',
    'Địa điểm: Nhà văn hóa Thanh niên.',
    'Lưu ý: Các em nhớ mang theo áo mưa.',
    'Bước 1: Chuẩn bị dây thừng và cọc lều.',
    'Mục tiêu gồm: rèn luyện kỹ năng và kỷ luật đội.',
    'tại sao: không viết hoa tên nhân vật ở đầu câu.',
  ];

  for (const line of cases) {
    const res = parseSpeakerPrefix(line);
    assert.equal(res.speaker, null, `Expected null speaker for: ${line}`);
    assert.equal(res.speech, line);
  }
});

test('cleanInlineStageDirections consistently cleans multiple inline cues in succession without /g state drift', () => {
  const first = cleanInlineStageDirections('Xin chào [nhạc nhỏ] bạn <chuckle> và (cười) em.');
  const second = cleanInlineStageDirections('Tiếp theo <sigh> và [vỗ tay] rồi <short pause>.');
  assert.equal(first, 'Xin chào bạn <chuckle> và em.');
  assert.equal(second, 'Tiếp theo <sigh> và rồi <short pause>.');

  const extracted = extractVocalTags(
    'Bạn ơi <laugh> nghe này <whispering> khẽ thôi <exhales> nhé <tsk>.'
  );
  assert.deepEqual(extracted, ['<laugh>', '<whispering>', '<exhales>', '<tsk>']);
});
