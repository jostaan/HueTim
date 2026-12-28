import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKFLOW_LENGTH_OPTIONS,
  WORKFLOW_STATE_META,
  estimatePodcastDurationSec,
  estimateTtsCalls,
  formatDraftDataToMarkdown,
  formatEstimatedDurationVi,
  formatOutlineDataToMarkdown,
  formatWorkflowErrorVi,
  getWorkflowProgressPercent,
  normalizeAiHistory,
  parseWorkflowNdjsonLine,
} from './workflowClient.ts';

test('parseWorkflowNdjsonLine handles valid JSON objects and ignores invalid/blank lines', () => {
  assert.equal(parseWorkflowNdjsonLine(''), null);
  assert.equal(parseWorkflowNdjsonLine('   \n'), null);
  assert.equal(parseWorkflowNdjsonLine('{bad json'), null);
  assert.equal(parseWorkflowNdjsonLine('[1,2,3]'), null);

  const parsed = parseWorkflowNdjsonLine(
    '{"type":"step_complete","step":"outline","workflowState":"outline"}\n'
  );
  assert.deepEqual(parsed, {
    type: 'step_complete',
    step: 'outline',
    workflowState: 'outline',
  });
});

test('normalizeAiHistory filters invalid entries and caps length at MAX_AI_HISTORY (10)', () => {
  const raw = Array.from({ length: 14 }, (_, idx) => ({
    textHash: `hash_${idx}`,
    step: 'polish',
    timestamp: 1000 + idx,
  }));
  const cleaned = normalizeAiHistory([
    ...raw,
    { bad: true },
    null,
    { textHash: '', step: 'outline', timestamp: 123 },
  ]);

  assert.equal(cleaned.length, 10);
  assert.equal(cleaned[0].textHash, 'hash_4');
  assert.equal(cleaned[9].textHash, 'hash_13');
});

test('formatOutlineDataToMarkdown and formatDraftDataToMarkdown normalize Vietnamese NFC cleanly', () => {
  const outlineMd = formatOutlineDataToMarkdown({
    suggestedTitle: 'Đêm lửa trại đầu tiên'.normalize('NFD'),
    nuclearSentence: 'Đoàn sinh trưởng thành qua hợp tác.'.normalize('NFD'),
    sections: [
      {
        heading: 'Mở đầu',
        purpose: 'Giới thiệu khung cảnh',
        keyPoints: ['Ánh lửa bập bùng'],
        transition: 'Vào phần sinh hoạt',
      },
    ],
  });
  assert.ok(outlineMd.includes('# Tiêu đề đề xuất: Đêm lửa trại đầu tiên'.normalize('NFC')));
  assert.ok(outlineMd.includes('### 1. Mở đầu'));
  assert.ok(outlineMd.includes('- *Cầu nối:* Vào phần sinh hoạt'));

  const draftMd = formatDraftDataToMarkdown({
    title: 'Bài ký sự',
    lead: 'Sapo ngắn gọn.',
    body: 'Thân bài rõ ràng.',
    signOff: 'Trưởng Tân',
  });
  assert.ok(draftMd.includes('# Bài ký sự'));
  assert.ok(draftMd.includes('*Sapo ngắn gọn.*'));
  assert.ok(draftMd.includes('Trưởng Tân'));
});

test('WORKFLOW_LENGTH_OPTIONS and WORKFLOW_STATE_META cover all 5 workflow states', () => {
  assert.equal(WORKFLOW_LENGTH_OPTIONS.length, 3);
  assert.deepEqual(Object.keys(WORKFLOW_STATE_META), [
    'idea',
    'outline',
    'draft',
    'polished',
    'podcastReady',
  ]);
  assert.equal(WORKFLOW_STATE_META.podcastReady.index, 4);
});

test('estimateTtsCalls mirrors server 900/3500 segment thresholds accurately', () => {
  assert.deepEqual(estimateTtsCalls('   '), { calls: 0, chars: 0, words: 0 });

  const short = estimateTtsCalls('Bài ngắn cho buổi họp đội.');
  assert.equal(short.calls, 1);
  assert.ok(short.chars > 0);
  assert.equal(short.words, 6);

  const twoCalls = estimateTtsCalls(
    `${'a'.repeat(850)}\n\n${'b'.repeat(900)}`
  );
  assert.equal(twoCalls.calls, 2);

  const threeCalls = estimateTtsCalls(
    `${'a'.repeat(880)}\n\n${'b'.repeat(3400)}\n\n${'c'.repeat(500)}`
  );
  assert.equal(threeCalls.calls, 3);
});

test('getWorkflowProgressPercent returns smooth progress across phases and steps', () => {
  assert.equal(getWorkflowProgressPercent('input', [], null), 0);
  assert.equal(getWorkflowProgressPercent('streaming', [], 'outline'), 12);
  assert.equal(getWorkflowProgressPercent('streaming', ['outline'], 'draft'), 37);
  assert.equal(
    getWorkflowProgressPercent('streaming', ['outline', 'draft'], null, true),
    50
  );
  assert.equal(
    getWorkflowProgressPercent('streaming', ['outline', 'draft', 'polish'], 'metadata'),
    87
  );
  assert.equal(
    getWorkflowProgressPercent(
      'review',
      ['outline', 'draft', 'polish', 'metadata'],
      null
    ),
    100
  );
});

test('formatWorkflowErrorVi translates known failure codes into clear Vietnamese', () => {
  assert.match(
    formatWorkflowErrorVi('Blocked by Safe from Harm', 'SAFE_FROM_HARM_REJECTED'),
    /ngưỡng an toàn/
  );
  assert.match(
    formatWorkflowErrorVi('quota exceeded', 'ALL_CANDIDATES_EXHAUSTED'),
    /hết hạn mức/
  );
  assert.match(
    formatWorkflowErrorVi('Failed to fetch', 'CLIENT_STREAM'),
    /gián đoạn/
  );
  assert.match(
    formatWorkflowErrorVi('401', 'HTTP_401'),
    /đăng nhập|API key/
  );
  assert.equal(
    formatWorkflowErrorVi('Lỗi riêng từ máy chủ.', 'OTHER'),
    'Lỗi riêng từ máy chủ.'
  );
});

test('estimatePodcastDurationSec and formatEstimatedDurationVi compute clear Vietnamese durations', () => {
  assert.equal(estimatePodcastDurationSec(0), 0);
  assert.equal(formatEstimatedDurationVi(0), '0 giây');
  assert.equal(formatEstimatedDurationVi(45), '~45 giây');
  assert.equal(formatEstimatedDurationVi(120), '~2 phút');
  assert.equal(formatEstimatedDurationVi(145), '~2 phút 25 giây');
  assert.ok(estimatePodcastDurationSec(290, 145) === 120);
});
