import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COOLDOWN_429_MS,
  COOLDOWN_5XX_MS,
  COOLDOWN_MODEL_UNAVAILABLE_MS,
  MAX_ATTEMPTS_PER_REQUEST,
  TEXT_CHAIN,
} from '../config/ai.ts';
import { TextJobManager } from '../services/text/jobManager.ts';
import {
  ResilienceState,
  buildCandidateList,
  runWithTextResilience,
} from './resilience.ts';

test('buildCandidateList orders model-outer, personal-key-inner, system-fallback-last', () => {
  const candidates = buildCandidateList({
    personalKeys: ['AIzaKey1111111111111111', 'AIzaKey2222222222222222', 'AIzaKey3333333333333333'],
    allowSystemFallback: true,
    systemKey: 'AIzaSysKey00000000000000',
  });

  // 5 models * 3 personal keys + 5 models * 1 sys key = 20
  assert.equal(candidates.length, TEXT_CHAIN.length * 4);
  assert.equal(candidates[0].model, TEXT_CHAIN[0].model);
  assert.equal(candidates[0].keySlot, 1);
  assert.equal(candidates[1].model, TEXT_CHAIN[0].model);
  assert.equal(candidates[1].keySlot, 2);
  assert.equal(candidates[2].model, TEXT_CHAIN[0].model);
  assert.equal(candidates[2].keySlot, 3);
  assert.equal(candidates[3].model, TEXT_CHAIN[1].model);
  assert.equal(candidates[3].keySlot, 1);
  assert.equal(candidates[TEXT_CHAIN.length * 3].model, TEXT_CHAIN[0].model);
  assert.equal(candidates[TEXT_CHAIN.length * 3].keySlot, 'sys');
});

test('buildCandidateList omits system key when personal keys exist and allowSystemFallback=false', () => {
  const candidates = buildCandidateList({
    personalKeys: ['AIzaKey1111111111111111'],
    allowSystemFallback: false,
    systemKey: 'AIzaSysKey00000000000000',
  });

  assert.equal(candidates.length, TEXT_CHAIN.length);
  assert.equal(candidates.every((c) => c.keySlot === 1), true);
});

test('429 skips immediately and puts candidate on 1h cooldown', async () => {
  const state = new ResilienceState();
  const seen: string[] = [];
  let nowMs = 1_000_000;

  const res = await runWithTextResilience({
    personalKeys: ['AIzaKey1111111111111111', 'AIzaKey2222222222222222'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    now: () => nowMs,
    sleep: async () => {},
    onChunk: () => {},
    streamFn: async function* ({ candidate }) {
      seen.push(`${candidate.model}:${candidate.keySlot}`);
      if (candidate.keySlot === 1 && candidate.model === TEXT_CHAIN[0].model) {
        const err = Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
        throw err;
      }
      yield 'Thành công';
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.keySlot, 2);
    assert.equal(res.model, TEXT_CHAIN[0].model);
  }
  assert.deepEqual(seen, [
    `${TEXT_CHAIN[0].model}:1`,
    `${TEXT_CHAIN[0].model}:2`,
  ]);

  // Verify 1h cooldown is active for key 1 + model 0
  const key1Cooldown = buildCandidateList({
    personalKeys: ['AIzaKey1111111111111111'],
    allowSystemFallback: false,
  })[0].cooldownId;
  assert.equal(
    state.isOnCooldown(key1Cooldown, TEXT_CHAIN[0].model, nowMs + COOLDOWN_429_MS - 1000),
    true
  );
  assert.equal(
    state.isOnCooldown(key1Cooldown, TEXT_CHAIN[0].model, nowMs + COOLDOWN_429_MS + 1000),
    false
  );
});

test('503 retries max 2 times with ~1.2s and ~2.5s delays then sets 2m cooldown', async () => {
  const state = new ResilienceState();
  const sleepCalls: number[] = [];
  const seen: string[] = [];
  const nowMs = 2_000_000;

  const res = await runWithTextResilience({
    personalKeys: ['AIzaKey1111111111111111', 'AIzaKey2222222222222222'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    now: () => nowMs,
    random: () => 0.5, // zero jitter -> exact 1200 and 2500
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
    onChunk: () => {},
    streamFn: async function* ({ candidate }) {
      seen.push(`${candidate.model}:${candidate.keySlot}`);
      if (candidate.keySlot === 1 && candidate.model === TEXT_CHAIN[0].model) {
        const err = Object.assign(new Error('Service Unavailable'), { status: 503 });
        throw err;
      }
      yield 'OK';
    },
  });

  assert.equal(res.ok, true);
  assert.deepEqual(sleepCalls, [1200, 2500]);
  assert.deepEqual(seen, [
    `${TEXT_CHAIN[0].model}:1`,
    `${TEXT_CHAIN[0].model}:1`,
    `${TEXT_CHAIN[0].model}:1`,
    `${TEXT_CHAIN[0].model}:2`,
  ]);

  const key1Cooldown = buildCandidateList({
    personalKeys: ['AIzaKey1111111111111111'],
    allowSystemFallback: false,
  })[0].cooldownId;
  assert.equal(
    state.isOnCooldown(key1Cooldown, TEXT_CHAIN[0].model, nowMs + COOLDOWN_5XX_MS - 1000),
    true
  );
});

test('API_KEY_INVALID marks key invalid and skips all remaining models of that key', async () => {
  const state = new ResilienceState();
  const seen: string[] = [];

  const res = await runWithTextResilience({
    personalKeys: ['AIzaBadKey1111111111111', 'AIzaGoodKey222222222222'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    sleep: async () => {},
    onChunk: () => {},
    streamFn: async function* ({ candidate }) {
      seen.push(`${candidate.model}:${candidate.keySlot}`);
      if (candidate.keySlot === 1) {
        throw new Error('400 API_KEY_INVALID');
      }
      yield 'Tốt';
    },
  });

  assert.equal(res.ok, true);
  assert.deepEqual(seen, [
    `${TEXT_CHAIN[0].model}:1`,
    `${TEXT_CHAIN[0].model}:2`,
  ]);

  // Next request with same invalid key 1 skips it immediately without calling streamFn
  seen.length = 0;
  await runWithTextResilience({
    personalKeys: ['AIzaBadKey1111111111111', 'AIzaGoodKey222222222222'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    sleep: async () => {},
    onChunk: () => {},
    streamFn: async function* ({ candidate }) {
      seen.push(`${candidate.model}:${candidate.keySlot}`);
      yield 'Tốt 2';
    },
  });
  assert.deepEqual(seen, [`${TEXT_CHAIN[0].model}:2`]);
});

test('400 request/safety error stops immediately without trying other candidates', async () => {
  const state = new ResilienceState();
  const seen: string[] = [];

  const res = await runWithTextResilience({
    personalKeys: ['AIzaKey1111111111111111', 'AIzaKey2222222222222222'],
    allowSystemFallback: true,
    systemKey: 'AIzaSysKey00000000000000',
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    sleep: async () => {},
    onChunk: () => {},
    streamFn: async function* ({ candidate }) {
      seen.push(`${candidate.model}:${candidate.keySlot}`);
      throw Object.assign(new Error('INVALID_ARGUMENT: content blocked'), {
        status: 400,
      });
    },
  });

  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'REQUEST_ERROR');
    assert.equal(res.retryable, false);
  }
  assert.equal(seen.length, 1);
});

test('404 NOT_FOUND falls back immediately to next older/lighter model and sets cooldown', async () => {
  const state = new ResilienceState();
  const seen: string[] = [];
  const nowMs = 3_000_000;

  const res = await runWithTextResilience({
    personalKeys: ['AIzaKey1111111111111111'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    now: () => nowMs,
    sleep: async () => {},
    onChunk: () => {},
    streamFn: async function* ({ candidate }) {
      seen.push(candidate.model);
      if (candidate.model === TEXT_CHAIN[0].model) {
        throw Object.assign(new Error('NOT_FOUND: model unavailable'), {
          status: 404,
        });
      }
      yield 'Chuyển model thành công';
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.model, TEXT_CHAIN[1].model);
  }
  assert.deepEqual(seen, [TEXT_CHAIN[0].model, TEXT_CHAIN[1].model]);

  const cooldownId = buildCandidateList({
    personalKeys: ['AIzaKey1111111111111111'],
    allowSystemFallback: false,
  })[0].cooldownId;
  assert.equal(
    state.isOnCooldown(
      cooldownId,
      TEXT_CHAIN[0].model,
      nowMs + COOLDOWN_MODEL_UNAVAILABLE_MS - 1000
    ),
    true
  );
  assert.equal(
    state.isOnCooldown(
      cooldownId,
      TEXT_CHAIN[0].model,
      nowMs + COOLDOWN_MODEL_UNAVAILABLE_MS + 1000
    ),
    false
  );
});

test('stream cut after first byte preserves partial text and returns retryable without switching candidates', async () => {
  const state = new ResilienceState();
  const chunks: string[] = [];
  const seen: string[] = [];

  const res = await runWithTextResilience({
    personalKeys: ['AIzaKey1111111111111111', 'AIzaKey2222222222222222'],
    allowSystemFallback: false,
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    sleep: async () => {},
    onChunk: (t) => chunks.push(t),
    streamFn: async function* ({ candidate }) {
      seen.push(`${candidate.model}:${candidate.keySlot}`);
      yield 'Một nửa bài viết ';
      throw new Error('ECONNRESET');
    },
  });

  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'STREAM_INTERRUPTED');
    assert.equal(res.retryable, true);
    assert.equal(res.partialTextEmitted, true);
  }
  assert.deepEqual(chunks, ['Một nửa bài viết ']);
  assert.equal(seen.length, 1);
});

test('MAX_ATTEMPTS_PER_REQUEST caps failed attempts and skips cooldown without counting', async () => {
  const state = new ResilienceState();
  const preCooledKey = buildCandidateList({
    personalKeys: ['AIzaKey1111111111111111'],
    allowSystemFallback: false,
  })[0].cooldownId;
  state.setCooldown(preCooledKey, TEXT_CHAIN[0].model, COOLDOWN_429_MS, 1000);

  let calls = 0;
  const res = await runWithTextResilience({
    personalKeys: [
      'AIzaKey1111111111111111',
      'AIzaKey2222222222222222',
      'AIzaKey3333333333333333',
      'AIzaKey4444444444444444',
    ],
    allowSystemFallback: true,
    systemKey: 'AIzaSysKey00000000000000',
    systemInstruction: 'sys',
    userPrompt: 'usr',
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    state,
    now: () => 2000,
    sleep: async () => {},
    onChunk: () => {},
    streamFn: async function* () {
      calls += 1;
      throw Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
    },
  });

  assert.equal(res.ok, false);
  assert.equal(calls, MAX_ATTEMPTS_PER_REQUEST);
});

test('TextJobManager limits concurrent jobs to 2 per user and releases on completion/cancel', () => {
  const mgr = new TextJobManager();
  const j1 = mgr.createJob({ uid: 'u1', contentId: 'c1', task: 'outline' });
  const j2 = mgr.createJob({ uid: 'u1', contentId: 'c2', task: 'draft' });
  const j3 = mgr.createJob({ uid: 'u1', contentId: 'c3', task: 'draft' });
  const otherUser = mgr.createJob({ uid: 'u2', contentId: 'c4', task: 'outline' });

  assert.ok(j1);
  assert.ok(j2);
  assert.equal(j3, null);
  assert.ok(otherUser);

  mgr.completeJob(j1.job.id, {
    model: TEXT_CHAIN[0].model,
    keySlot: 'sys',
    usedSystemFallback: false,
  });

  const j4 = mgr.createJob({ uid: 'u1', contentId: 'c3', task: 'draft' });
  assert.ok(j4);

  const cancelled = mgr.cancelJob(j2.job.id, 'u1');
  assert.equal(cancelled?.status, 'cancelled');
  assert.equal(j2.abortController.signal.aborted, true);
  assert.equal(mgr.getActiveCount('u1'), 1);
});
