import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXT_CHAIN } from '../../config/ai.ts';
import {
  createModelChainResolver,
  isEligibleFreeTextModel,
  rankTextModelCandidates,
  scoreTextModel,
} from './modelSelector.ts';

test('modelSelector ranks gemini-helium #1 ahead of older/lighter free-tier models', () => {
  const shuffled = [
    'models/gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-4-hydrogen',
    'gemini-3.6-flash',
    'models/gemini-helium',
  ];

  const ranked = rankTextModelCandidates(shuffled);
  assert.deepEqual(
    ranked.map((item) => item.model),
    [
      'gemini-helium',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
    ]
  );
  assert.equal(ranked[0].thinkingLevel, 'MEDIUM');
  assert.equal(ranked[1].thinkingLevel, 'MEDIUM');
  assert.equal(ranked[2].thinkingLevel, undefined);
});

test('modelSelector excludes paid-only, deprecated, and non-text models from free-tier auto-selection', () => {
  const blocked = [
    'gemini-4-carbon',
    'gemini-4-neon',
    'gemini-4-argon',
    'gemini-1.5-flash',
    'gemini-2.0-flash',
    'gemini-pro',
    'gemini-3.8-flash-tts',
    'gemini-3.8-flash-lite-tts',
    'gemini-3.5-image',
    'gemini-live-2.5',
    'gemini-embedding-001',
    'lyria-3',
    'veo-3',
  ];

  for (const id of blocked) {
    assert.equal(isEligibleFreeTextModel(id), false, `${id} should be excluded`);
  }

  assert.equal(isEligibleFreeTextModel('gemini-helium'), true);
  assert.equal(isEligibleFreeTextModel('gemini-4-hydrogen'), true);
  assert.equal(isEligibleFreeTextModel('gemini-4-carbon', { includePaidModels: true }), true);
});

test('scoreTextModel ranks future Gemini Flash releases above older generations', () => {
  assert.ok(scoreTextModel('gemini-5.0-flash') > scoreTextModel('gemini-4.5-flash'));
  assert.ok(scoreTextModel('gemini-4.5-flash') > scoreTextModel('gemini-helium'));
  assert.ok(scoreTextModel('gemini-helium') > scoreTextModel('gemini-4-hydrogen'));
  assert.ok(scoreTextModel('gemini-4-hydrogen') > scoreTextModel('gemini-3.8-flash'));
  assert.ok(scoreTextModel('gemini-3.8-flash') > scoreTextModel('gemini-3.6-flash'));
  assert.ok(scoreTextModel('gemini-3.6-flash') > scoreTextModel('gemini-3.5-flash-lite'));

  const rankedWithFuture = rankTextModelCandidates(
    [
      'gemini-3.8-flash',
      'gemini-4.5-flash',
      'gemini-helium',
      'gemini-4-carbon', // paid-only must remain blocked
    ],
    TEXT_CHAIN,
    { includeDiscoveredUnknown: true }
  );
  assert.deepEqual(
    rankedWithFuture.map((m) => m.model),
    ['gemini-4.5-flash', 'gemini-helium', 'gemini-3.8-flash']
  );
});

test('createModelChainResolver caches results within TTL and falls back cleanly on error/empty', async () => {
  let calls = 0;
  let nowMs = 10_000;
  let shouldFail = false;

  const resolver = createModelChainResolver({
    ttlMs: 60_000,
    errorBackoffMs: 5_000,
    now: () => nowMs,
    listModelsFn: async () => {
      calls += 1;
      if (shouldFail) {
        throw new Error('network down');
      }
      return ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-helium'];
    },
  });

  // Initial cache matches static TEXT_CHAIN
  assert.deepEqual(
    resolver.getCachedChain().map((m) => m.model),
    TEXT_CHAIN.map((m) => m.model)
  );

  // First call fetches and caches
  const first = await resolver.resolveActiveChain({ apiKey: 'AIzaTestKey' });
  assert.equal(calls, 1);
  assert.equal(first[0].model, 'gemini-helium');

  // Within TTL uses cache without calling listModelsFn
  nowMs += 30_000;
  await resolver.resolveActiveChain({ apiKey: 'AIzaTestKey' });
  assert.equal(calls, 1);

  // After TTL expires and fails, keeps previous valid chain
  nowMs += 40_000;
  shouldFail = true;
  const afterFail = await resolver.resolveActiveChain({ apiKey: 'AIzaTestKey' });
  assert.equal(calls, 2);
  assert.equal(afterFail[0].model, 'gemini-helium');

  // Empty discovery falls back to TEXT_CHAIN
  assert.deepEqual(
    rankTextModelCandidates([]).map((m) => m.model),
    TEXT_CHAIN.map((m) => m.model)
  );
});
