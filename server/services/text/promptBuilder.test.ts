import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTextPrompt,
  INPUT_LIMITS,
  validateTextStreamInput,
} from './promptBuilder.ts';

test('validateTextStreamInput enforces length bounds and section target requirement', () => {
  const tooLongIdea = validateTextStreamInput({
    contentId: 'cnt_1',
    task: 'outline',
    idea: 'a'.repeat(INPUT_LIMITS.idea + 1),
  });
  assert.equal(tooLongIdea.ok, false);

  const tooLongNote = validateTextStreamInput({
    contentId: 'cnt_1',
    task: 'draft',
    outline: '1. Mở đầu',
    note: 'b'.repeat(INPUT_LIMITS.note + 1),
  });
  assert.equal(tooLongNote.ok, false);

  const missingTarget = validateTextStreamInput({
    contentId: 'cnt_1',
    task: 'section',
    currentText: 'Đoạn một.\n\nĐoạn hai.',
  });
  assert.equal(missingTarget.ok, false);

  const valid = validateTextStreamInput({
    contentId: 'cnt_1',
    task: 'outline',
    idea: 'Tổ chức lễ tuyên hứa Thiếu đoàn'.normalize('NFD'),
    genreId: 'bc1-tin',
    styleId: 'g1',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.idea, valid.data.idea.normalize('NFC'));
  }
});

test('buildTextPrompt places stable editorial/genre/style first and only filled profile + matched glossary in dynamic suffix', () => {
  const validated = validateTextStreamInput({
    contentId: 'cnt_1',
    task: 'draft',
    title: 'Lễ Tuyên hứa Đội Hải Âu',
    idea: 'Sáu bạn Thiếu sinh làm lễ Tuyên hứa.',
    outline: '1. Mở đầu\n2. Diễn biến',
    genreId: 'bc1-tin',
    styleId: 'g1',
    profile: {
      penName: 'Sóc Nâu',
      unit: 'Liên đoàn Sóng Xanh',
      role: '',
      viewpoint: '',
      audience: 'Phụ huynh',
    },
    glossary: [
      {
        term: 'Tuyên hứa',
        definition: 'Nghi lễ chính thức gia nhập phong trào.',
        usage: 'Lễ Tuyên hứa',
        verified: true,
      },
      {
        term: 'Huy hiệu Rừng',
        definition: 'Khóa huấn luyện Huynh trưởng.',
        verified: true,
      },
    ],
  });

  assert.equal(validated.ok, true);
  if (!validated.ok) return;

  const built = buildTextPrompt(validated.data);
  assert.ok(built.systemInstruction.includes('Tòa soạn HUỆ TÍM'));
  assert.ok(built.systemInstruction.includes('THỂ LOẠI ĐÃ CHỌN: Tin'));
  assert.ok(built.systemInstruction.includes('GIỌNG ĐIỆU CHỦ ĐẠO: G1'));
  assert.ok(built.userPrompt.includes('Sóc Nâu – Liên đoàn Sóng Xanh'));
  assert.ok(!built.userPrompt.includes('Vai trò:'));
  assert.equal(built.matchedGlossaryCount, 1);
  assert.ok(built.userPrompt.includes('Tuyên hứa'));
  assert.ok(!built.userPrompt.includes('Huy hiệu Rừng'));
});

test('buildTextPrompt script task instructs speaker dialogue format and Gemini vocal burst tags without bracketed prose cues', () => {
  const validated = validateTextStreamInput({
    contentId: 'cnt_script_1',
    task: 'script',
    title: 'Đêm lửa trại Thiếu đoàn',
    idea: 'Hai huynh trưởng trò chuyện ôn kỷ niệm trại hè.',
    outline: '1. Mở đầu\n2. Kỷ niệm dựng lều',
    genreId: 'bc1-tin',
    styleId: 'g1',
  });

  assert.equal(validated.ok, true);
  if (!validated.ok) return;

  const built = buildTextPrompt(validated.data);
  assert.ok(built.userPrompt.includes('Tên nhân vật: Lời thoại'));
  assert.ok(built.userPrompt.includes('<chuckle>'));
  assert.ok(built.userPrompt.includes('<sigh>'));
  assert.ok(built.userPrompt.includes('<short pause>'));
  assert.ok(built.userPrompt.includes('TUYỆT ĐỐI KHÔNG viết mô tả biểu cảm'));
});
