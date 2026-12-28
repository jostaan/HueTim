import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeIdeaTitleKey,
  type SuggestedIdeaItem,
} from '../../shared/ideas.ts';
import {
  buildTitleSignature,
  deduplicateSuggestedIdeas,
  isDuplicateTitleSignature,
  jaccardTokenSimilarity,
  validateSuggestedIdeasPayload,
} from './ideaDedup.ts';

function makeIdea(
  title: string,
  overrides: Partial<SuggestedIdeaItem> = {}
): SuggestedIdeaItem {
  return {
    title,
    description: 'Mô tả ngắn gọn và cụ thể về sinh hoạt hàng đội tại đơn vị.',
    mainMessage: 'Đoàn sinh học tinh thần tự chủ qua việc thực hành.',
    audience: 'Huynh trưởng và đoàn sinh',
    genreIds: ['bc1-tin'],
    groupId: 'g03-sinh-hoat-thuc-dia',
    angle: 'Theo chân một đội trong buổi sinh hoạt cuối tuần để ghi nhận thực tế.',
    ...overrides,
  };
}

test('normalizeIdeaTitleKey removes accents, đ/Đ, punctuation, and extra spaces', () => {
  assert.equal(
    normalizeIdeaTitleKey('Lễ Tuyên Hứa: Đàn Chim Non — Mùa Thu!'),
    'le tuyen hua dan chim non mua thu'
  );
  assert.equal(
    normalizeIdeaTitleKey('  Đội  trưởng   tự  tổ  chức  trại  '),
    'doi truong tu to chuc trai'
  );
});

test('Jaccard similarity and deduplication catch >= 0.7 overlap and đ/Đ accent variants', () => {
  const existing = [
    buildTitleSignature('Đội trưởng tự dựng lều chữ A dưới mưa'),
  ];

  // Accent/punctuation variation -> exact match
  assert.equal(
    isDuplicateTitleSignature(
      buildTitleSignature('Doi truong tu dung leu chu A duoi mua!'),
      existing
    ),
    true
  );

  // High token overlap (>= 0.7) -> duplicate
  // 8/9 words overlap => Jaccard = 8/9 = 0.889
  const nearDup = buildTitleSignature(
    'Đội trưởng tự dựng lều chữ A trong mưa'
  );
  const sim = jaccardTokenSimilarity(nearDup.tokens, existing[0].tokens);
  assert.ok(sim >= 0.7);
  assert.equal(isDuplicateTitleSignature(nearDup, existing), true);

  // Distinct topic (< 0.7) -> kept
  const distinct = buildTitleSignature(
    'Ghi chép từ sổ tay nút dây của ngành Ấu'
  );
  assert.equal(isDuplicateTitleSignature(distinct, existing), false);
});

test('deduplicateSuggestedIdeas filters against static, user, exclude, and within-batch duplicates', () => {
  const candidates = [
    makeIdea('Trại cuối tuần của một đội Thiếu'),
    makeIdea('Trại cuối tuần của một đội Thiếu mới'), // >= 0.7 with item 1
    makeIdea('Nhật ký trực bếp dã ngoại ngành Kha'), // matches exclude
    makeIdea('Học nút dây qua trò chơi tiếp sức'), // matches user
    makeIdea('Buổi sinh hoạt hàng đội ngoài công viên'), // unique
  ];

  const result = deduplicateSuggestedIdeas(candidates, {
    staticTitles: ['Câu chuyện dưới cờ về lòng trung thực'],
    userTitles: ['Học nút dây qua trò chơi tiếp sức'],
    excludeTitles: ['Nhật ký trực bếp dã ngoại ngành Kha'],
  });

  assert.equal(result.droppedDuplicates, 3);
  assert.equal(result.kept.length, 2);
  assert.equal(result.kept[0].title, 'Trại cuối tuần của một đội Thiếu');
  assert.equal(result.kept[1].title, 'Buổi sinh hoạt hàng đội ngoài công viên');
});

test('validateSuggestedIdeasPayload requires 5 items, valid field lengths, and valid genreIds/groupId', () => {
  const validGenres = new Set(['bc1-tin', 'gd2-huong-dan-thuc-hanh']);
  const validGroups = new Set(['g03-sinh-hoat-thuc-dia']);

  const validFive = {
    ideas: [
      makeIdea('Ý tưởng số một'),
      makeIdea('Ý tưởng số hai'),
      makeIdea('Ý tưởng số ba'),
      makeIdea('Ý tưởng số bốn'),
      makeIdea('Ý tưởng số năm'),
    ],
  };
  assert.equal(
    validateSuggestedIdeasPayload(validFive, validGenres, validGroups).ok,
    true
  );

  // Wrong count (4 items) -> parse_error
  const fourItems = { ideas: validFive.ideas.slice(0, 4) };
  const resCount = validateSuggestedIdeasPayload(
    fourItems,
    validGenres,
    validGroups
  );
  assert.equal(resCount.ok, false);
  if (!resCount.ok) {
    assert.equal(resCount.code, 'parse_error');
  }

  // Invalid genreId -> parse_error
  const badGenre = {
    ideas: [
      makeIdea('Ý 1', { genreIds: ['unknown-genre'] }),
      ...validFive.ideas.slice(1),
    ],
  };
  assert.equal(
    validateSuggestedIdeasPayload(badGenre, validGenres, validGroups).ok,
    false
  );

  // Too long title (> 90) -> parse_error
  const tooLongTitle = {
    ideas: [
      makeIdea('a'.repeat(91)),
      ...validFive.ideas.slice(1),
    ],
  };
  assert.equal(
    validateSuggestedIdeasPayload(tooLongTitle, validGenres, validGroups).ok,
    false
  );
});
