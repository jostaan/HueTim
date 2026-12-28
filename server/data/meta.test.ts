import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeIdeaTitleKey } from '../../shared/ideas.ts';
import { GENRES } from './genres.ts';
import { IDEA_GROUPS, STATIC_IDEAS } from './ideas.ts';
import { STYLES } from './styles.ts';

test('genres and styles match attached documentation counts and valid colorIndex', () => {
  assert.equal(GENRES.length, 18);
  assert.equal(STYLES.length, 11);

  for (const genre of GENRES) {
    assert.ok([0, 1, 2].includes(genre.colorIndex));
    assert.ok(genre.structure.length > 0);
    assert.ok(genre.forbidden.length > 0);
  }

  for (const style of STYLES) {
    assert.ok([0, 1, 2].includes(style.colorIndex));
    assert.ok(style.soul.length > 0);
  }

  const seed = JSON.parse(
    fs.readFileSync('server/data/glossary.seed.json', 'utf8')
  ) as Array<{ term: string; definition: string }>;
  assert.equal(seed.length, 93);
});

test('static ideas pool has 10 groups, 70-80 unique topics, valid genreIds, and 7-8 items per group', () => {
  assert.equal(IDEA_GROUPS.length, 10);
  assert.ok(
    STATIC_IDEAS.length >= 70 && STATIC_IDEAS.length <= 80,
    `Expected 70-80 static ideas, got ${STATIC_IDEAS.length}`
  );

  const validGenreIds = new Set(GENRES.map((g) => g.id));
  const groupCounts = new Map<string, number>();
  for (const grp of IDEA_GROUPS) {
    assert.ok([0, 1, 2].includes(grp.colorIndex));
    groupCounts.set(grp.id, 0);
  }

  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  for (const idea of STATIC_IDEAS) {
    assert.ok(!seenIds.has(idea.id), `Duplicate idea id: ${idea.id}`);
    seenIds.add(idea.id);

    const titleKey = normalizeIdeaTitleKey(idea.title);
    assert.ok(titleKey.length > 0);
    assert.ok(!seenTitles.has(titleKey), `Duplicate normalized title: ${idea.title}`);
    seenTitles.add(titleKey);

    assert.ok(groupCounts.has(idea.groupId), `Invalid groupId: ${idea.groupId}`);
    groupCounts.set(idea.groupId, (groupCounts.get(idea.groupId) ?? 0) + 1);

    assert.ok(idea.description.trim().length > 10);
    assert.ok(idea.mainMessage.trim().length > 5);
    assert.ok(idea.audience.trim().length > 2);
    assert.ok(idea.angle.trim().length > 10);
    assert.ok(idea.genreIds.length >= 1 && idea.genreIds.length <= 2);

    for (const gid of idea.genreIds) {
      assert.ok(validGenreIds.has(gid), `Invalid genreId ${gid} in ${idea.id}`);
    }
  }

  for (const [groupId, count] of groupCounts.entries()) {
    assert.ok(
      count >= 7 && count <= 8,
      `Group ${groupId} has ${count} items (expected 7-8)`
    );
  }
});
