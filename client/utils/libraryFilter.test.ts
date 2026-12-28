import assert from 'node:assert/strict';
import test from 'node:test';
import type { ContentDoc } from '../services/store.ts';
import {
  buildPlaylistCandidates,
  filterAndSortLibraryItems,
  findNextPlayableIndex,
  isContentAudioStale,
} from './libraryFilter.ts';

function makeDoc(partial: Partial<ContentDoc> & { id: string }): ContentDoc {
  return {
    kind: 'article',
    title: 'Tiêu đề mặc định',
    idea: '',
    genreId: 'bc1-tin',
    styleId: 'g1',
    stage: 'final',
    outline: '',
    text: 'Nội dung mẫu cho kiểm thử.',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...partial,
  };
}

test('filterAndSortLibraryItems supports kind filter, genre filter, accent-insensitive search with đ/Đ, and genre sort', () => {
  const genres = new Map([
    ['bc1-tin', 'Tin'],
    ['gd1-huong-dan', 'Hướng dẫn'],
    ['bc5-ky', 'Ký'],
  ]);

  const docs: ContentDoc[] = [
    makeDoc({
      id: '1',
      kind: 'article',
      title: 'Kỷ niệm đêm lửa trại Đà Lạt',
      genreId: 'bc5-ky',
      updatedAt: '2026-12-01T08:00:00.000Z',
    }),
    makeDoc({
      id: '2',
      kind: 'podcast',
      title: 'Bản tin Hướng đạo đầu tuần',
      genreId: 'bc1-tin',
      updatedAt: '2026-12-02T08:00:00.000Z',
    }),
    makeDoc({
      id: '3',
      kind: 'article',
      title: 'Hướng dẫn nút dây thòng lọng',
      genreId: 'gd1-huong-dan',
      updatedAt: '2026-12-03T08:00:00.000Z',
    }),
  ];

  // Search "da lat" matches "Đà Lạt"
  const searched = filterAndSortLibraryItems(docs, {
    kindFilter: 'all',
    genreFilter: 'all',
    sortBy: 'newest',
    searchQuery: 'da lat',
    genreNameMap: genres,
  });
  assert.deepEqual(
    searched.map((d) => d.id),
    ['1']
  );

  // Filter podcast only
  const podcastsOnly = filterAndSortLibraryItems(docs, {
    kindFilter: 'podcast',
    genreFilter: 'all',
    sortBy: 'newest',
    searchQuery: '',
    genreNameMap: genres,
  });
  assert.deepEqual(
    podcastsOnly.map((d) => d.id),
    ['2']
  );

  // Sort by genre alphabetically (Vietnamese: Hướng dẫn < Ký < Tin)
  const byGenre = filterAndSortLibraryItems(docs, {
    kindFilter: 'all',
    genreFilter: 'all',
    sortBy: 'genre',
    searchQuery: '',
    genreNameMap: genres,
  });
  assert.deepEqual(
    byGenre.map((d) => d.id),
    ['3', '1', '2']
  );
});

test('isContentAudioStale flags content edited > 1.5s after audioTextAt', () => {
  const fresh = makeDoc({
    id: 'f',
    textUpdatedAt: '2026-12-01T10:00:00.000Z',
    podcast: {
      voicePresetId: 'van-son',
      audioId: 'aud1',
      audioTextAt: '2026-12-01T10:00:01.000Z',
      lastVoicedAt: '2026-12-01T10:00:05.000Z',
    },
  });
  assert.equal(isContentAudioStale(fresh), false);

  const stale = makeDoc({
    id: 's',
    textUpdatedAt: '2026-12-01T10:05:00.000Z',
    podcast: {
      voicePresetId: 'van-son',
      audioId: 'aud1',
      audioTextAt: '2026-12-01T10:00:00.000Z',
      lastVoicedAt: '2026-12-01T10:00:05.000Z',
    },
  });
  assert.equal(isContentAudioStale(stale), true);
});

test('playlist skips tracks without complete audio and stops at end of queue', () => {
  const docs: ContentDoc[] = [
    makeDoc({
      id: 'p1',
      kind: 'podcast',
      podcast: { voicePresetId: 'van-son', audioId: 'a1', audioTextAt: '', lastVoicedAt: '' },
    }),
    makeDoc({
      id: 'p2',
      kind: 'podcast',
      podcast: { voicePresetId: 'van-son', audioId: 'a2_partial', audioTextAt: '', lastVoicedAt: '' },
    }),
    makeDoc({
      id: 'p3',
      kind: 'podcast',
      podcast: { voicePresetId: 'van-son', audioId: 'a3', audioTextAt: '', lastVoicedAt: '' },
    }),
  ];
  const ready = new Set(['a1', 'a3']);
  const candidates = buildPlaylistCandidates(docs, ready);
  assert.equal(candidates.length, 3);
  assert.equal(candidates[0].hasCompleteAudio, true);
  assert.equal(candidates[1].hasCompleteAudio, false);
  assert.equal(candidates[2].hasCompleteAudio, true);

  assert.equal(findNextPlayableIndex(candidates, 0, 1), 2);
  assert.equal(findNextPlayableIndex(candidates, 2, 1), null);
  assert.equal(findNextPlayableIndex(candidates, 2, -1), 0);
});
