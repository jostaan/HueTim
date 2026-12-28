import assert from 'node:assert/strict';
import test from 'node:test';
import { selectQuickSampleIdeas, type IdeaCatalogItem } from '../../shared/ideas.ts';
import { appendExcludeTitles, EXCLUDE_TITLES_CAP } from './ideaSuggestStore.ts';
import { computeIdeaDocId } from './store.ts';

function item(
  id: string,
  title: string,
  genreIds: string[],
  source: 'static' | 'ai' | 'user' = 'static',
  createdAt?: string
): IdeaCatalogItem {
  return {
    id,
    groupId: 'g03-sinh-hoat-thuc-dia',
    title,
    description: 'Mô tả mẫu.',
    mainMessage: 'Thông điệp mẫu.',
    audience: 'Đoàn sinh',
    genreIds,
    angle: 'Hướng triển khai mẫu.',
    source,
    createdAt,
  };
}

test('computeIdeaDocId is deterministic across accents/punctuation for idempotent double-click writes', async () => {
  const id1 = await computeIdeaDocId('Đội trưởng tự tổ chức trại cuối tuần!');
  const id2 = await computeIdeaDocId('doi truong tu to chuc trai cuoi tuan');
  assert.equal(id1, id2);
  assert.match(id1, /^ai_[a-zA-Z0-9]+$/);
});

test('selectQuickSampleIdeas filters by selected genre and prioritizes newest user-added ideas (limit 6)', () => {
  const staticPool: IdeaCatalogItem[] = [
    item('s1', 'Tin tĩnh 1', ['bc1-tin']),
    item('s2', 'Tin tĩnh 2', ['bc1-tin']),
    item('s3', 'Tin tĩnh 3', ['bc1-tin']),
    item('s4', 'Tin tĩnh 4', ['bc1-tin']),
    item('s5', 'Tin tĩnh 5', ['bc1-tin']),
    item('s6', 'Tin tĩnh 6', ['bc1-tin']),
    item('s7', 'Phóng sự tĩnh', ['bc4-phong-su']),
  ];
  const userPool: IdeaCatalogItem[] = [
    item('u_old', 'Tin người dùng cũ', ['bc1-tin'], 'ai', '2026-01-01T10:00:00Z'),
    item('u_new', 'Tin người dùng mới', ['bc1-tin'], 'ai', '2026-02-01T10:00:00Z'),
    item('u_other', 'Phóng sự riêng', ['bc4-phong-su'], 'user', '2026-03-01T10:00:00Z'),
  ];

  const picks = selectQuickSampleIdeas({
    genreId: 'bc1-tin',
    userIdeas: userPool,
    staticIdeas: staticPool,
    limit: 6,
  });

  assert.equal(picks.length, 6);
  assert.equal(picks[0].id, 'u_new');
  assert.equal(picks[1].id, 'u_old');
  assert.ok(picks.every((p) => p.genreIds.includes('bc1-tin')));
});

test('appendExcludeTitles deduplicates normalized titles and caps history at 30 newest entries', () => {
  const initial = Array.from({ length: 28 }, (_, i) => `Ý tưởng cũ ${i + 1}`);
  const incoming = [
    'Ý tưởng cũ 1', // duplicate
    'ý tưởng cũ 2!', // normalized duplicate
    'Ý mới A',
    'Ý mới B',
    'Ý mới C',
    'Ý mới D',
  ];
  const next = appendExcludeTitles(initial, incoming, EXCLUDE_TITLES_CAP);
  assert.equal(next.length, 30);
  assert.equal(next[next.length - 1], 'Ý mới D');
  assert.equal(next[0], 'Ý tưởng cũ 3');
});
